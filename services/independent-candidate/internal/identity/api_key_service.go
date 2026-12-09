package identity

import (
	"context"
	"crypto/rand"
	"errors"
	"io"
	"strings"
	"time"
)

var (
	// ErrRepositoryNotFound is the only absence signal repository adapters may
	// return. The service maps it to ErrUnauthorized on owner-scoped operations.
	ErrRepositoryNotFound = errors.New("identity repository record not found")
	// ErrServiceUnavailable hides every repository implementation failure.
	ErrServiceUnavailable = errors.New("identity service unavailable")
)

// APIKeyRepository is the persistence seam for APIKeyService. Owner-facing
// reads and mutations are scoped by both owner and key ID. FindByID exists only
// for authenticating a presented credential whose key ID is embedded in the
// credential; the stored record remains the authority for its owner subject.
//
// RevokeBySubjectAndID is atomic and idempotent: the first successful call
// transitions an active key and fixes RevokedAt; later or concurrent calls for
// the same owner and key return that unchanged revoked record. A missing key or
// owner mismatch returns ErrRepositoryNotFound.
type APIKeyRepository interface {
	Create(context.Context, APIKey) error
	ListBySubject(context.Context, SubjectID) ([]APIKey, error)
	FindByID(context.Context, KeyID) (APIKey, error)
	FindBySubjectAndID(context.Context, SubjectID, KeyID) (APIKey, error)
	RevokeBySubjectAndID(context.Context, SubjectID, KeyID, time.Time) (APIKey, error)
}

// APIKeySummary is safe to return from owner-facing list and revoke methods.
// It intentionally excludes both plaintext and the secret digest.
type APIKeySummary struct {
	ID        KeyID
	SubjectID SubjectID
	Prefix    string
	Status    KeyStatus
	Policy    AccessPolicy
	CreatedAt time.Time
	RevokedAt *time.Time
}

// AuthorizedAPIKey is the minimal verified identity context passed to future
// request policy code. It contains no reusable credential material.
type AuthorizedAPIKey struct {
	ID        KeyID
	SubjectID SubjectID
	Policy    AccessPolicy
}

type clock func() time.Time

// APIKeyService owns key lifecycle and authorization semantics. Repository
// adapters only persist atomic state changes; they do not decide policy.
type APIKeyService struct {
	repository APIKeyRepository
	now        clock
	entropy    io.Reader
}

func NewAPIKeyService(repository APIKeyRepository) (*APIKeyService, error) {
	return newAPIKeyService(repository, time.Now, rand.Reader)
}

func newAPIKeyService(repository APIKeyRepository, now clock, entropy io.Reader) (*APIKeyService, error) {
	if repository == nil || now == nil || entropy == nil {
		return nil, ErrInvalid
	}
	return &APIKeyService{repository: repository, now: now, entropy: entropy}, nil
}

// Create returns plaintext exactly once. Only the persistence-safe APIKey is
// passed to the repository.
func (service *APIKeyService) Create(ctx context.Context, subjectID SubjectID, policy AccessPolicy) (CreatedAPIKey, error) {
	created, err := createAPIKey(subjectID, policy, service.now(), service.entropy)
	if err != nil {
		return CreatedAPIKey{}, err
	}
	if err := service.repository.Create(ctx, created.Key); err != nil {
		return CreatedAPIKey{}, ErrServiceUnavailable
	}
	return created, nil
}

func (service *APIKeyService) List(ctx context.Context, subjectID SubjectID) ([]APIKeySummary, error) {
	if _, err := ParseSubjectID(string(subjectID)); err != nil {
		return nil, ErrInvalid
	}
	keys, err := service.repository.ListBySubject(ctx, subjectID)
	if err != nil {
		return nil, ErrServiceUnavailable
	}
	summaries := make([]APIKeySummary, 0, len(keys))
	for _, key := range keys {
		if !validStoredKey(key) || key.SubjectID != subjectID {
			return nil, ErrServiceUnavailable
		}
		summaries = append(summaries, summarizeAPIKey(key))
	}
	return summaries, nil
}

// Revoke is owner-scoped and idempotent. Its atomicity is part of the
// repository contract, so this method never implements a racy read-then-write.
func (service *APIKeyService) Revoke(ctx context.Context, subjectID SubjectID, keyID KeyID) (APIKeySummary, error) {
	if _, err := ParseSubjectID(string(subjectID)); err != nil {
		return APIKeySummary{}, ErrUnauthorized
	}
	if _, err := ParseKeyID(string(keyID)); err != nil {
		return APIKeySummary{}, ErrUnauthorized
	}
	key, err := service.repository.RevokeBySubjectAndID(ctx, subjectID, keyID, service.now().UTC())
	if err != nil {
		return APIKeySummary{}, mapOwnerRepositoryError(err)
	}
	if !validStoredKey(key) || key.SubjectID != subjectID || key.ID != keyID || key.Status != KeyRevoked || key.RevokedAt == nil {
		return APIKeySummary{}, ErrServiceUnavailable
	}
	return summarizeAPIKey(key), nil
}

func (service *APIKeyService) Authorize(ctx context.Context, plaintext string, request AuthorizationRequest) (AuthorizedAPIKey, error) {
	keyID, err := keyIDFromPlaintext(plaintext)
	if err != nil {
		return AuthorizedAPIKey{}, ErrUnauthorized
	}
	if _, err := ParseSubjectID(string(request.SubjectID)); err != nil {
		return AuthorizedAPIKey{}, ErrUnauthorized
	}
	key, err := service.repository.FindBySubjectAndID(ctx, request.SubjectID, keyID)
	if err != nil {
		return AuthorizedAPIKey{}, mapOwnerRepositoryError(err)
	}
	if !validStoredKey(key) || key.ID != keyID || key.SubjectID != request.SubjectID {
		return AuthorizedAPIKey{}, ErrServiceUnavailable
	}
	if Authorize(key, plaintext, request) != nil {
		return AuthorizedAPIKey{}, ErrUnauthorized
	}
	return AuthorizedAPIKey{ID: key.ID, SubjectID: key.SubjectID, Policy: clonePolicy(key.Policy)}, nil
}

// Authenticate verifies an API-key-only request. The owner subject is always
// taken from the repository record selected by the credential's embedded key
// ID; callers cannot nominate or override it.
func (service *APIKeyService) Authenticate(ctx context.Context, plaintext string, requirements AuthenticationRequirements) (AuthorizedAPIKey, error) {
	keyID, err := keyIDFromPlaintext(plaintext)
	if err != nil {
		return AuthorizedAPIKey{}, ErrUnauthorized
	}
	key, err := service.repository.FindByID(ctx, keyID)
	if err != nil {
		return AuthorizedAPIKey{}, mapOwnerRepositoryError(err)
	}
	if !validStoredKey(key) || key.ID != keyID {
		return AuthorizedAPIKey{}, ErrServiceUnavailable
	}
	request := AuthorizationRequest{
		SubjectID:             key.SubjectID,
		RequiredScope:         requirements.RequiredScope,
		Model:                 requirements.Model,
		EstimatedCostMicroUSD: requirements.EstimatedCostMicroUSD,
	}
	if Authorize(key, plaintext, request) != nil {
		return AuthorizedAPIKey{}, ErrUnauthorized
	}
	return AuthorizedAPIKey{ID: key.ID, SubjectID: key.SubjectID, Policy: clonePolicy(key.Policy)}, nil
}

// AuthenticateCatalog verifies the key and one catalog-read scope without
// treating the model allowlist as a request for any particular model. The
// returned policy remains the authority used by the catalog service to filter
// the response, including the explicit empty-allowlist deny-all case.
func (service *APIKeyService) AuthenticateCatalog(ctx context.Context, plaintext string, requiredScope Scope) (AuthorizedAPIKey, error) {
	keyID, err := keyIDFromPlaintext(plaintext)
	if err != nil {
		return AuthorizedAPIKey{}, ErrUnauthorized
	}
	key, err := service.repository.FindByID(ctx, keyID)
	if err != nil {
		return AuthorizedAPIKey{}, mapOwnerRepositoryError(err)
	}
	if !validStoredKey(key) || key.ID != keyID {
		return AuthorizedAPIKey{}, ErrServiceUnavailable
	}
	if authorizeCredentialAndScope(key, plaintext, requiredScope) != nil {
		return AuthorizedAPIKey{}, ErrUnauthorized
	}
	return AuthorizedAPIKey{ID: key.ID, SubjectID: key.SubjectID, Policy: clonePolicy(key.Policy)}, nil
}

func mapOwnerRepositoryError(err error) error {
	if errors.Is(err, ErrRepositoryNotFound) {
		return ErrUnauthorized
	}
	return ErrServiceUnavailable
}

func summarizeAPIKey(key APIKey) APIKeySummary {
	summary := APIKeySummary{
		ID: key.ID, SubjectID: key.SubjectID, Prefix: key.Prefix, Status: key.Status,
		Policy: clonePolicy(key.Policy), CreatedAt: key.CreatedAt,
	}
	if key.RevokedAt != nil {
		revokedAt := *key.RevokedAt
		summary.RevokedAt = &revokedAt
	}
	return summary
}

func keyIDFromPlaintext(plaintext string) (KeyID, error) {
	keyEnd := len(secretPrefix) + len(keyIDPrefix) + (idEntropyBytes * 2)
	if !strings.HasPrefix(plaintext, secretPrefix) || len(plaintext) <= keyEnd+1 || plaintext[keyEnd] != '_' {
		return "", ErrInvalid
	}
	return ParseKeyID(plaintext[len(secretPrefix):keyEnd])
}
