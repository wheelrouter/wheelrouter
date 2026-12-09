// Package identity contains pure domain primitives for the independent
// candidate's future identity authority. It has no persistence, transport or
// authentication-framework dependency.
package identity

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"io"
	"strings"
	"time"
)

const (
	subjectIDPrefix = "sub_"
	keyIDPrefix     = "key_"
	secretPrefix    = "wrr_"
	idEntropyBytes  = 16
	keyEntropyBytes = 32
)

var (
	ErrInvalid      = errors.New("invalid identity input")
	ErrUnauthorized = errors.New("unauthorized")
)

// SubjectID and KeyID are stable, opaque identifiers. Their concrete format
// is validated at construction so zero values never become valid identities.
type SubjectID string
type KeyID string
type Scope string

// ScopeSessionCreate is a control-plane permission. It must always be named
// explicitly and is intentionally excluded from wildcard scope grants.
const ScopeSessionCreate Scope = "sessions:create"

func NewSubjectID() (SubjectID, error) { return newSubjectID(rand.Reader) }
func NewKeyID() (KeyID, error)         { return newKeyID(rand.Reader) }

func ParseSubjectID(value string) (SubjectID, error) {
	if !validOpaqueID(value, subjectIDPrefix) {
		return "", ErrInvalid
	}
	return SubjectID(value), nil
}

func ParseKeyID(value string) (KeyID, error) {
	if !validOpaqueID(value, keyIDPrefix) {
		return "", ErrInvalid
	}
	return KeyID(value), nil
}

func ParseScope(value string) (Scope, error) {
	if value == "" || len(value) > 64 {
		return "", ErrInvalid
	}
	for _, char := range value {
		if (char < 'a' || char > 'z') && (char < '0' || char > '9') && !strings.ContainsRune(":._-", char) {
			return "", ErrInvalid
		}
	}
	return Scope(value), nil
}

// ScopeGrant is deliberately explicit: All grants ordinary valid scopes but
// never a control-plane scope that requires an exact grant. All must have no
// Values; otherwise at least one exact scope is required. There is no ambiguous
// empty slice that could silently mean either deny-all or allow-all.
type ScopeGrant struct {
	All    bool
	Values []Scope
}

// ModelAllowlist being present with no values means deny every model. A nil
// allowlist means no model restriction.
type ModelAllowlist struct {
	Values []string
}

type Restrictions struct {
	MaxRequestCostMicroUSD *int64
	ModelAllowlist         *ModelAllowlist
}

type AccessPolicy struct {
	Scopes       ScopeGrant
	Restrictions *Restrictions
}

type KeyStatus string

const (
	KeyActive  KeyStatus = "active"
	KeyRevoked KeyStatus = "revoked"
)

// APIKey is the persistence-safe form. SecretHash is a one-way SHA-256 digest
// of 256 bits of generated key entropy; PlaintextKey is intentionally absent.
type APIKey struct {
	ID         KeyID
	SubjectID  SubjectID
	Prefix     string
	SecretHash [sha256.Size]byte
	Status     KeyStatus
	Policy     AccessPolicy
	CreatedAt  time.Time
	RevokedAt  *time.Time
}

// CreatedAPIKey is the one-time creation result. Callers must return Plaintext
// to the customer once and persist only Key.
type CreatedAPIKey struct {
	Key       APIKey
	Plaintext string
}

type AuthorizationRequest struct {
	SubjectID             SubjectID
	RequiredScope         Scope
	Model                 string
	EstimatedCostMicroUSD int64
}

// AuthenticationRequirements are the policy inputs for an API-key-only SDK
// request. The subject is deliberately absent: it is loaded with the key from
// trusted persistence rather than supplied by an HTTP client.
type AuthenticationRequirements struct {
	RequiredScope         Scope
	Model                 string
	EstimatedCostMicroUSD int64
}

func CreateAPIKey(subjectID SubjectID, policy AccessPolicy, now time.Time) (CreatedAPIKey, error) {
	return createAPIKey(subjectID, policy, now, rand.Reader)
}

func createAPIKey(subjectID SubjectID, policy AccessPolicy, now time.Time, entropy io.Reader) (CreatedAPIKey, error) {
	if _, err := ParseSubjectID(string(subjectID)); err != nil || now.IsZero() || validatePolicy(policy) != nil {
		return CreatedAPIKey{}, ErrInvalid
	}
	id, err := newKeyID(entropy)
	if err != nil {
		return CreatedAPIKey{}, ErrInvalid
	}
	secretEntropy := make([]byte, keyEntropyBytes)
	if _, err := io.ReadFull(entropy, secretEntropy); err != nil {
		return CreatedAPIKey{}, ErrInvalid
	}
	plaintext := secretPrefix + string(id) + "_" + base64.RawURLEncoding.EncodeToString(secretEntropy)
	digest := sha256.Sum256([]byte(plaintext))
	return CreatedAPIKey{
		Key: APIKey{
			ID: id, SubjectID: subjectID, Prefix: plaintext[:16], SecretHash: digest,
			Status: KeyActive, Policy: clonePolicy(policy), CreatedAt: now.UTC(),
		},
		Plaintext: plaintext,
	}, nil
}

// Authorize applies identity ownership, key state, secret, scope and optional
// request restrictions. Every denial returns the same error so callers cannot
// use this boundary to discover subjects, keys, scopes or limits.
func Authorize(key APIKey, plaintext string, request AuthorizationRequest) error {
	if key.SubjectID != request.SubjectID || request.EstimatedCostMicroUSD < 0 {
		return ErrUnauthorized
	}
	if _, err := ParseSubjectID(string(request.SubjectID)); err != nil {
		return ErrUnauthorized
	}
	if authorizeCredentialAndScope(key, plaintext, request.RequiredScope) != nil {
		return ErrUnauthorized
	}
	if restrictions := key.Policy.Restrictions; restrictions != nil {
		if restrictions.MaxRequestCostMicroUSD != nil && request.EstimatedCostMicroUSD > *restrictions.MaxRequestCostMicroUSD {
			return ErrUnauthorized
		}
		if restrictions.ModelAllowlist != nil && !containsString(restrictions.ModelAllowlist.Values, request.Model) {
			return ErrUnauthorized
		}
	}
	return nil
}

func authorizeCredentialAndScope(key APIKey, plaintext string, requiredScope Scope) error {
	if !validStoredKey(key) || key.Status != KeyActive || key.RevokedAt != nil {
		return ErrUnauthorized
	}
	if _, err := ParseScope(string(requiredScope)); err != nil {
		return ErrUnauthorized
	}
	presented := sha256.Sum256([]byte(plaintext))
	if subtle.ConstantTimeCompare(key.SecretHash[:], presented[:]) != 1 {
		return ErrUnauthorized
	}
	if !containsScope(key.Policy.Scopes.Values, requiredScope) &&
		(!key.Policy.Scopes.All || scopeRequiresExplicitGrant(requiredScope)) {
		return ErrUnauthorized
	}
	return nil
}

func scopeRequiresExplicitGrant(scope Scope) bool {
	return scope == ScopeSessionCreate
}

func RevokeAPIKey(key APIKey, subjectID SubjectID, now time.Time) (APIKey, error) {
	if !validStoredKey(key) || key.SubjectID != subjectID || key.Status != KeyActive || key.RevokedAt != nil || now.IsZero() || now.Before(key.CreatedAt) {
		return APIKey{}, ErrUnauthorized
	}
	revokedAt := now.UTC()
	key.Status = KeyRevoked
	key.RevokedAt = &revokedAt
	return key, nil
}

func validatePolicy(policy AccessPolicy) error {
	if policy.Scopes.All == (len(policy.Scopes.Values) > 0) {
		return ErrInvalid
	}
	seenScopes := make(map[Scope]struct{}, len(policy.Scopes.Values))
	for _, scope := range policy.Scopes.Values {
		if _, err := ParseScope(string(scope)); err != nil {
			return ErrInvalid
		}
		if _, exists := seenScopes[scope]; exists {
			return ErrInvalid
		}
		seenScopes[scope] = struct{}{}
	}
	if policy.Restrictions == nil {
		return nil
	}
	if maximum := policy.Restrictions.MaxRequestCostMicroUSD; maximum != nil && *maximum < 0 {
		return ErrInvalid
	}
	if allowlist := policy.Restrictions.ModelAllowlist; allowlist != nil {
		seenModels := make(map[string]struct{}, len(allowlist.Values))
		for _, model := range allowlist.Values {
			if model == "" || len(model) > 256 || strings.TrimSpace(model) != model {
				return ErrInvalid
			}
			if _, exists := seenModels[model]; exists {
				return ErrInvalid
			}
			seenModels[model] = struct{}{}
		}
	}
	return nil
}

func clonePolicy(policy AccessPolicy) AccessPolicy {
	cloned := AccessPolicy{Scopes: ScopeGrant{All: policy.Scopes.All, Values: append([]Scope(nil), policy.Scopes.Values...)}}
	if policy.Restrictions == nil {
		return cloned
	}
	cloned.Restrictions = &Restrictions{MaxRequestCostMicroUSD: policy.Restrictions.MaxRequestCostMicroUSD}
	if policy.Restrictions.MaxRequestCostMicroUSD != nil {
		maximum := *policy.Restrictions.MaxRequestCostMicroUSD
		cloned.Restrictions.MaxRequestCostMicroUSD = &maximum
	}
	if policy.Restrictions.ModelAllowlist != nil {
		cloned.Restrictions.ModelAllowlist = &ModelAllowlist{Values: append([]string(nil), policy.Restrictions.ModelAllowlist.Values...)}
	}
	return cloned
}

func newSubjectID(entropy io.Reader) (SubjectID, error) {
	value, err := newOpaqueID(subjectIDPrefix, entropy)
	return SubjectID(value), err
}

func newKeyID(entropy io.Reader) (KeyID, error) {
	value, err := newOpaqueID(keyIDPrefix, entropy)
	return KeyID(value), err
}

func newOpaqueID(prefix string, entropy io.Reader) (string, error) {
	random := make([]byte, idEntropyBytes)
	if _, err := io.ReadFull(entropy, random); err != nil {
		return "", ErrInvalid
	}
	return prefix + hex.EncodeToString(random), nil
}

func validOpaqueID(value, prefix string) bool {
	if !strings.HasPrefix(value, prefix) || len(value) != len(prefix)+(idEntropyBytes*2) {
		return false
	}
	encoded := strings.TrimPrefix(value, prefix)
	if encoded != strings.ToLower(encoded) {
		return false
	}
	_, err := hex.DecodeString(encoded)
	return err == nil
}

func validStoredKey(key APIKey) bool {
	if _, err := ParseKeyID(string(key.ID)); err != nil {
		return false
	}
	if _, err := ParseSubjectID(string(key.SubjectID)); err != nil {
		return false
	}
	if key.CreatedAt.IsZero() || len(key.Prefix) != 16 || !strings.HasPrefix(key.Prefix, secretPrefix+keyIDPrefix) {
		return false
	}
	if key.SecretHash == ([sha256.Size]byte{}) || validatePolicy(key.Policy) != nil {
		return false
	}
	if key.Status == KeyActive {
		return key.RevokedAt == nil
	}
	return key.Status == KeyRevoked && key.RevokedAt != nil && !key.RevokedAt.Before(key.CreatedAt)
}

func containsScope(scopes []Scope, required Scope) bool {
	for _, scope := range scopes {
		if scope == required {
			return true
		}
	}
	return false
}

func containsString(values []string, required string) bool {
	for _, value := range values {
		if value == required {
			return true
		}
	}
	return false
}
