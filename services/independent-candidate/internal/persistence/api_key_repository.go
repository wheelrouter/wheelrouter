package persistence

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

var ErrRepositoryUnavailable = errors.New("candidate identity repository unavailable")

const apiKeyColumns = `id, subject_id, prefix, secret_digest, status, scope_all, scopes, restrictions, created_at, revoked_at`

const joinedAPIKeyColumns = `api_key.id, api_key.subject_id, api_key.prefix, api_key.secret_digest, api_key.status, api_key.scope_all, api_key.scopes, api_key.restrictions, api_key.created_at, api_key.revoked_at`

const insertAPIKeySQL = `
INSERT INTO independent_candidate_identity.api_keys
    (id, subject_id, prefix, secret_digest, status, scope_all, scopes, restrictions, created_at, revoked_at)
SELECT $1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10
FROM independent_candidate_identity.subjects AS subject
WHERE subject.id = $2 AND subject.status = 'active' AND subject.disabled_at IS NULL`

const listAPIKeysBySubjectSQL = `
SELECT ` + apiKeyColumns + `
FROM independent_candidate_identity.api_keys
WHERE subject_id = $1
ORDER BY created_at DESC, id ASC`

const findAPIKeyByIDSQL = `
SELECT ` + joinedAPIKeyColumns + `
FROM independent_candidate_identity.api_keys AS api_key
JOIN independent_candidate_identity.subjects AS subject ON subject.id = api_key.subject_id
WHERE api_key.id = $1 AND subject.status = 'active' AND subject.disabled_at IS NULL`

const findAPIKeyBySubjectAndIDSQL = `
SELECT ` + joinedAPIKeyColumns + `
FROM independent_candidate_identity.api_keys AS api_key
JOIN independent_candidate_identity.subjects AS subject ON subject.id = api_key.subject_id
WHERE api_key.subject_id = $1 AND api_key.id = $2
  AND subject.status = 'active' AND subject.disabled_at IS NULL`

// revokeAPIKeyBySubjectAndIDSQL is deliberately one statement. PostgreSQL
// serializes concurrent updates to the row; only the first active transition
// fixes revoked_at and increments version, while retries return that same row.
const revokeAPIKeyBySubjectAndIDSQL = `
UPDATE independent_candidate_identity.api_keys
SET status = 'revoked',
    revoked_at = CASE WHEN status = 'active' THEN $3 ELSE revoked_at END,
    version = CASE WHEN status = 'active' THEN version + 1 ELSE version END
WHERE subject_id = $1 AND id = $2 AND status IN ('active', 'revoked')
RETURNING ` + apiKeyColumns

// PostgresAPIKeyRepository persists only the independent candidate identity
// model. It owns no connection lifecycle and never runs migrations.
type PostgresAPIKeyRepository struct {
	db *sql.DB
}

var _ identity.APIKeyRepository = (*PostgresAPIKeyRepository)(nil)

func NewPostgresAPIKeyRepository(db *sql.DB) (*PostgresAPIKeyRepository, error) {
	if db == nil {
		return nil, identity.ErrInvalid
	}
	return &PostgresAPIKeyRepository{db: db}, nil
}

func (repository *PostgresAPIKeyRepository) Create(ctx context.Context, key identity.APIKey) error {
	scopes, restrictions, err := encodePolicy(key.Policy)
	if err != nil {
		return ErrRepositoryUnavailable
	}
	result, err := repository.db.ExecContext(
		ctx,
		insertAPIKeySQL,
		string(key.ID),
		string(key.SubjectID),
		key.Prefix,
		key.SecretHash[:],
		string(key.Status),
		key.Policy.Scopes.All,
		scopes,
		restrictions,
		key.CreatedAt.UTC(),
		utcTimePointer(key.RevokedAt),
	)
	if err != nil {
		return ErrRepositoryUnavailable
	}
	rowsAffected, err := result.RowsAffected()
	if err != nil {
		return ErrRepositoryUnavailable
	}
	if rowsAffected != 1 {
		return identity.ErrRepositoryNotFound
	}
	return nil
}

// ListBySubject intentionally includes keys belonging to a disabled subject.
// This is owner-scoped lifecycle history, not an authentication decision.
func (repository *PostgresAPIKeyRepository) ListBySubject(ctx context.Context, subjectID identity.SubjectID) ([]identity.APIKey, error) {
	rows, err := repository.db.QueryContext(ctx, listAPIKeysBySubjectSQL, string(subjectID))
	if err != nil {
		return nil, ErrRepositoryUnavailable
	}
	defer rows.Close()

	keys := make([]identity.APIKey, 0)
	for rows.Next() {
		key, scanErr := scanAPIKey(rows)
		if scanErr != nil {
			return nil, ErrRepositoryUnavailable
		}
		keys = append(keys, key)
	}
	if err := rows.Err(); err != nil {
		return nil, ErrRepositoryUnavailable
	}
	return keys, nil
}

func (repository *PostgresAPIKeyRepository) FindByID(ctx context.Context, keyID identity.KeyID) (identity.APIKey, error) {
	return scanAPIKey(repository.db.QueryRowContext(ctx, findAPIKeyByIDSQL, string(keyID)))
}

func (repository *PostgresAPIKeyRepository) FindBySubjectAndID(ctx context.Context, subjectID identity.SubjectID, keyID identity.KeyID) (identity.APIKey, error) {
	return scanAPIKey(repository.db.QueryRowContext(ctx, findAPIKeyBySubjectAndIDSQL, string(subjectID), string(keyID)))
}

// RevokeBySubjectAndID remains available for disabled subjects so account
// shutdown and cleanup can revoke outstanding credentials. Authentication
// reads above independently require the owning subject to remain active.
func (repository *PostgresAPIKeyRepository) RevokeBySubjectAndID(ctx context.Context, subjectID identity.SubjectID, keyID identity.KeyID, now time.Time) (identity.APIKey, error) {
	return scanAPIKey(repository.db.QueryRowContext(
		ctx,
		revokeAPIKeyBySubjectAndIDSQL,
		string(subjectID),
		string(keyID),
		now.UTC(),
	))
}

type rowScanner interface {
	Scan(...any) error
}

type persistedRestrictions struct {
	MaxRequestCostMicroUSD *int64    `json:"max_request_cost_micro_usd,omitempty"`
	ModelAllowlist         *[]string `json:"model_allowlist,omitempty"`
}

func encodePolicy(policy identity.AccessPolicy) ([]byte, any, error) {
	scopeValues := make([]string, len(policy.Scopes.Values))
	for index, scope := range policy.Scopes.Values {
		scopeValues[index] = string(scope)
	}
	scopes, err := json.Marshal(scopeValues)
	if err != nil {
		return nil, nil, err
	}
	if policy.Restrictions == nil {
		return scopes, nil, nil
	}
	persisted := persistedRestrictions{MaxRequestCostMicroUSD: policy.Restrictions.MaxRequestCostMicroUSD}
	if policy.Restrictions.ModelAllowlist != nil {
		values := append([]string(nil), policy.Restrictions.ModelAllowlist.Values...)
		persisted.ModelAllowlist = &values
	}
	restrictions, err := json.Marshal(persisted)
	if err != nil {
		return nil, nil, err
	}
	return scopes, restrictions, nil
}

func decodePolicy(scopeAll bool, scopesJSON, restrictionsJSON []byte) (identity.AccessPolicy, error) {
	var values []string
	if err := json.Unmarshal(scopesJSON, &values); err != nil || values == nil {
		return identity.AccessPolicy{}, ErrRepositoryUnavailable
	}
	scopes := make([]identity.Scope, len(values))
	for index, value := range values {
		scope, err := identity.ParseScope(value)
		if err != nil {
			return identity.AccessPolicy{}, ErrRepositoryUnavailable
		}
		scopes[index] = scope
	}
	policy := identity.AccessPolicy{Scopes: identity.ScopeGrant{All: scopeAll, Values: scopes}}
	if restrictionsJSON == nil {
		return policy, nil
	}
	var persisted persistedRestrictions
	if err := json.Unmarshal(restrictionsJSON, &persisted); err != nil {
		return identity.AccessPolicy{}, ErrRepositoryUnavailable
	}
	policy.Restrictions = &identity.Restrictions{MaxRequestCostMicroUSD: persisted.MaxRequestCostMicroUSD}
	if persisted.ModelAllowlist != nil {
		policy.Restrictions.ModelAllowlist = &identity.ModelAllowlist{Values: append([]string(nil), (*persisted.ModelAllowlist)...)}
	}
	return policy, nil
}

func scanAPIKey(row rowScanner) (identity.APIKey, error) {
	var (
		id, subjectID, prefix, status string
		digest                        []byte
		scopeAll                      bool
		scopes, restrictions          []byte
		createdAt                     time.Time
		revokedAt                     sql.NullTime
	)
	if err := row.Scan(&id, &subjectID, &prefix, &digest, &status, &scopeAll, &scopes, &restrictions, &createdAt, &revokedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return identity.APIKey{}, identity.ErrRepositoryNotFound
		}
		return identity.APIKey{}, ErrRepositoryUnavailable
	}
	parsedID, err := identity.ParseKeyID(id)
	if err != nil {
		return identity.APIKey{}, ErrRepositoryUnavailable
	}
	parsedSubjectID, err := identity.ParseSubjectID(subjectID)
	if err != nil || len(digest) != sha256.Size {
		return identity.APIKey{}, ErrRepositoryUnavailable
	}
	policy, err := decodePolicy(scopeAll, scopes, restrictions)
	if err != nil {
		return identity.APIKey{}, ErrRepositoryUnavailable
	}
	key := identity.APIKey{
		ID: parsedID, SubjectID: parsedSubjectID, Prefix: prefix,
		Status: identity.KeyStatus(status), Policy: policy, CreatedAt: createdAt.UTC(),
	}
	copy(key.SecretHash[:], digest)
	if revokedAt.Valid {
		value := revokedAt.Time.UTC()
		key.RevokedAt = &value
	}
	return key, nil
}

func utcTimePointer(value *time.Time) any {
	if value == nil {
		return nil
	}
	return value.UTC()
}
