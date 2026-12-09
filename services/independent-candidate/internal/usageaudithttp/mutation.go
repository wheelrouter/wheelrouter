package usageaudithttp

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usagerecovery"
)

const (
	RecoveryPath                = "/v1/operator/usage/recovery"
	maximumMutationRequestBytes = 16 << 10
)

// OperatorPrincipalAuthenticator authenticates the same evidence used by the
// read-only boundary and returns a stable, non-secret principal identifier.
type OperatorPrincipalAuthenticator interface {
	AuthenticateOperatorPrincipal(context.Context, AuthenticationEvidence) (string, error)
}

// DecisionIDResolver turns an opaque client idempotency key into a stable,
// non-secret decision ID. The raw key is never passed to persistence.
type DecisionIDResolver interface {
	ResolveDecisionID(context.Context, string, string) (string, error)
}

type RecoveryService interface {
	Resolve(context.Context, usagerecovery.Command) (usagerecovery.Decision, error)
}

type MutationHandler struct {
	authenticator OperatorPrincipalAuthenticator
	ids           DecisionIDResolver
	recovery      RecoveryService
}

func NewMutationHandler(authenticator OperatorPrincipalAuthenticator, ids DecisionIDResolver, recovery RecoveryService) (*MutationHandler, error) {
	if authenticator == nil || ids == nil || recovery == nil {
		return nil, ErrInvalidConfiguration
	}
	return &MutationHandler{authenticator: authenticator, ids: ids, recovery: recovery}, nil
}

func (handler *MutationHandler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	setSecurityHeaders(w.Header())
	if request.URL.EscapedPath() != request.URL.Path || request.URL.Path != RecoveryPath {
		http.NotFound(w, request)
		return
	}
	if request.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
		return
	}
	if request.URL.RawQuery != "" || !jsonContentType(request.Header.Get("Content-Type")) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	principal, err := handler.authenticator.AuthenticateOperatorPrincipal(request.Context(), authenticationEvidence(request))
	if err != nil || !validMutationName(principal) {
		writeError(w, http.StatusUnauthorized, "unauthorized", "Unauthorized")
		return
	}
	idempotencyKeys := request.Header.Values("Idempotency-Key")
	if len(idempotencyKeys) != 1 || !validMutationName(idempotencyKeys[0]) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	input, err := decodeMutationRequest(request.Body)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	decisionID, err := handler.ids.ResolveDecisionID(request.Context(), principal, idempotencyKeys[0])
	if err != nil || !validMutationName(decisionID) {
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
		return
	}
	command, err := input.command(decisionID, principal)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
		return
	}
	decision, err := handler.recovery.Resolve(request.Context(), command)
	if err != nil {
		writeRecoveryError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, mutationResponseFromDecision(decision))
}

type mutationReceiptRequest struct {
	ReceiptID         string `json:"receipt_id"`
	ProviderRequestID string `json:"provider_request_id,omitempty"`
	InputTokens       *int64 `json:"input_tokens"`
	OutputTokens      *int64 `json:"output_tokens"`
	ActualMicroUSD    *int64 `json:"actual_micro_usd"`
}

type mutationRequest struct {
	RequestID  string                     `json:"request_id"`
	AttemptID  string                     `json:"attempt_id"`
	Decision   usagerecovery.DecisionKind `json:"decision"`
	ReasonCode string                     `json:"reason_code"`
	Receipt    *mutationReceiptRequest    `json:"receipt,omitempty"`
}

func (request mutationRequest) command(decisionID, principal string) (usagerecovery.Command, error) {
	command := usagerecovery.Command{
		DecisionID: decisionID, RequestID: request.RequestID, AttemptID: request.AttemptID,
		OperatorID: principal, ReasonCode: request.ReasonCode, Kind: request.Decision,
	}
	if request.Receipt != nil {
		if request.Receipt.InputTokens == nil || request.Receipt.OutputTokens == nil || request.Receipt.ActualMicroUSD == nil {
			return usagerecovery.Command{}, usagerecovery.ErrInvalidInput
		}
		command.Settlement = &usagerecovery.Settlement{
			ReceiptID: request.Receipt.ReceiptID, ProviderRequestID: request.Receipt.ProviderRequestID,
			InputTokens: *request.Receipt.InputTokens, OutputTokens: *request.Receipt.OutputTokens, ActualMicroUSD: *request.Receipt.ActualMicroUSD,
		}
	}
	if err := usagerecovery.ValidateCommand(command); err != nil {
		return usagerecovery.Command{}, err
	}
	return command, nil
}

func decodeMutationRequest(body io.Reader) (mutationRequest, error) {
	if body == nil {
		return mutationRequest{}, usagerecovery.ErrInvalidInput
	}
	data, err := io.ReadAll(io.LimitReader(body, maximumMutationRequestBytes+1))
	if err != nil || len(data) == 0 || len(data) > maximumMutationRequestBytes || !utf8.Valid(data) || rejectDuplicateJSONFields(data) != nil {
		return mutationRequest{}, usagerecovery.ErrInvalidInput
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	var request mutationRequest
	if err := decoder.Decode(&request); err != nil {
		return mutationRequest{}, usagerecovery.ErrInvalidInput
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return mutationRequest{}, usagerecovery.ErrInvalidInput
	}
	return request, nil
}

func rejectDuplicateJSONFields(data []byte) error {
	decoder := json.NewDecoder(bytes.NewReader(data))
	var walk func() error
	walk = func() error {
		token, err := decoder.Token()
		if err != nil {
			return err
		}
		delimiter, composite := token.(json.Delim)
		if !composite {
			return nil
		}
		switch delimiter {
		case '{':
			seen := map[string]struct{}{}
			for decoder.More() {
				nameToken, err := decoder.Token()
				if err != nil {
					return err
				}
				name, ok := nameToken.(string)
				if !ok {
					return usagerecovery.ErrInvalidInput
				}
				if _, duplicate := seen[name]; duplicate {
					return usagerecovery.ErrInvalidInput
				}
				seen[name] = struct{}{}
				if err := walk(); err != nil {
					return err
				}
			}
			_, err = decoder.Token()
			return err
		case '[':
			for decoder.More() {
				if err := walk(); err != nil {
					return err
				}
			}
			_, err = decoder.Token()
			return err
		default:
			return usagerecovery.ErrInvalidInput
		}
	}
	if err := walk(); err != nil {
		return err
	}
	if _, err := decoder.Token(); !errors.Is(err, io.EOF) {
		return usagerecovery.ErrInvalidInput
	}
	return nil
}

func jsonContentType(value string) bool {
	mediaType, parameters, err := mime.ParseMediaType(value)
	if err != nil || mediaType != "application/json" {
		return false
	}
	for name, value := range parameters {
		if strings.ToLower(name) != "charset" || !strings.EqualFold(value, "utf-8") {
			return false
		}
	}
	return true
}

func validMutationName(value string) bool {
	if value == "" || len(value) > 256 || !utf8.ValidString(value) || strings.TrimSpace(value) != value {
		return false
	}
	for _, character := range value {
		if character < 0x21 || character == 0x7f {
			return false
		}
	}
	return true
}

func writeRecoveryError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, usagerecovery.ErrInvalidInput):
		writeError(w, http.StatusBadRequest, "invalid_request", "Invalid request")
	case errors.Is(err, usagerecovery.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "Not found")
	case errors.Is(err, usagerecovery.ErrInvalidTransition), errors.Is(err, usagerecovery.ErrConflict):
		writeError(w, http.StatusConflict, "conflict", "Conflict")
	default:
		writeError(w, http.StatusServiceUnavailable, "service_unavailable", "Service unavailable")
	}
}

type mutationReceiptResponse struct {
	ReceiptID         string `json:"receipt_id"`
	ProviderRequestID string `json:"provider_request_id,omitempty"`
	InputTokens       int64  `json:"input_tokens"`
	OutputTokens      int64  `json:"output_tokens"`
	ActualMicroUSD    int64  `json:"actual_micro_usd"`
}

type mutationResponse struct {
	Object     string                     `json:"object"`
	DecisionID string                     `json:"decision_id"`
	RequestID  string                     `json:"request_id"`
	AttemptID  string                     `json:"attempt_id"`
	Decision   usagerecovery.DecisionKind `json:"decision"`
	ReasonCode string                     `json:"reason_code"`
	Receipt    *mutationReceiptResponse   `json:"receipt,omitempty"`
	DecidedAt  string                     `json:"decided_at"`
}

func mutationResponseFromDecision(decision usagerecovery.Decision) mutationResponse {
	response := mutationResponse{
		Object: "wheelrouter.usage_recovery.v1", DecisionID: decision.DecisionID,
		RequestID: decision.RequestID, AttemptID: decision.AttemptID, Decision: decision.Kind,
		ReasonCode: decision.ReasonCode, DecidedAt: decision.DecidedAt.UTC().Format(time.RFC3339Nano),
	}
	if decision.Settlement != nil {
		response.Receipt = &mutationReceiptResponse{
			ReceiptID: decision.Settlement.ReceiptID, ProviderRequestID: decision.Settlement.ProviderRequestID,
			InputTokens: decision.Settlement.InputTokens, OutputTokens: decision.Settlement.OutputTokens, ActualMicroUSD: decision.Settlement.ActualMicroUSD,
		}
	}
	return response
}

type readOnlyAuthenticatorAdapter struct {
	source OperatorPrincipalAuthenticator
}

func (adapter readOnlyAuthenticatorAdapter) AuthenticateOperator(ctx context.Context, evidence AuthenticationEvidence) error {
	principal, err := adapter.source.AuthenticateOperatorPrincipal(ctx, evidence)
	if err != nil || !validMutationName(principal) {
		return errors.New("operator authentication failed")
	}
	return nil
}

// AsReadOnlyAuthenticator lets one operator authority protect both the
// read-only audit and mutation handlers without changing the existing reader
// contract.
func AsReadOnlyAuthenticator(source OperatorPrincipalAuthenticator) (OperatorAuthenticator, error) {
	if source == nil {
		return nil, ErrInvalidConfiguration
	}
	return readOnlyAuthenticatorAdapter{source: source}, nil
}
