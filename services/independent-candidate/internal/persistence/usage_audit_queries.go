package persistence

import (
	"context"
	"database/sql"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageaudit"
)

const listPendingUsageSQL = `
SELECT request_id, model, reserved_micro_usd, updated_at
FROM independent_candidate_identity.usage_ledger_records
WHERE state = 'pending'
ORDER BY updated_at ASC, request_id ASC
LIMIT $1`

const listPendingUsageAfterSQL = `
SELECT request_id, model, reserved_micro_usd, updated_at
FROM independent_candidate_identity.usage_ledger_records
WHERE state = 'pending'
  AND (updated_at, request_id) > ($1, $2)
ORDER BY updated_at ASC, request_id ASC
LIMIT $3`

type PostgresUsageAuditReader struct{ db *sql.DB }

var _ usageaudit.Reader = (*PostgresUsageAuditReader)(nil)

func NewPostgresUsageAuditReader(db *sql.DB) (*PostgresUsageAuditReader, error) {
	if db == nil {
		return nil, usageaudit.ErrInvalidConfiguration
	}
	return &PostgresUsageAuditReader{db: db}, nil
}

func (reader *PostgresUsageAuditReader) ListPending(ctx context.Context, query usageaudit.Query) (usageaudit.FactPage, error) {
	if reader == nil || reader.db == nil || ctx == nil || ctx.Err() != nil || !validUsageAuditQuery(query) {
		return usageaudit.FactPage{}, usageaudit.ErrInvalidInput
	}
	rowLimit := query.Limit + 1
	var (
		rows *sql.Rows
		err  error
	)
	if query.After == nil {
		rows, err = reader.db.QueryContext(ctx, listPendingUsageSQL, rowLimit)
	} else {
		rows, err = reader.db.QueryContext(ctx, listPendingUsageAfterSQL,
			query.After.PendingSince.UTC(), query.After.RequestID, rowLimit,
		)
	}
	if err != nil {
		return usageaudit.FactPage{}, ErrRepositoryUnavailable
	}
	defer rows.Close()

	facts := make([]usageaudit.PendingFact, 0, rowLimit)
	for rows.Next() {
		var fact usageaudit.PendingFact
		if err := rows.Scan(&fact.RequestID, &fact.Model, &fact.ReservedMicroUSD, &fact.PendingSince); err != nil {
			return usageaudit.FactPage{}, ErrRepositoryUnavailable
		}
		fact.PendingSince = fact.PendingSince.UTC()
		if !validUsageAuditFact(fact) {
			return usageaudit.FactPage{}, ErrRepositoryUnavailable
		}
		facts = append(facts, fact)
	}
	if rows.Err() != nil {
		return usageaudit.FactPage{}, ErrRepositoryUnavailable
	}
	page := usageaudit.FactPage{Facts: facts}
	if len(facts) > query.Limit {
		page.Facts = facts[:query.Limit]
		last := page.Facts[len(page.Facts)-1]
		page.Next = &usageaudit.Cursor{PendingSince: last.PendingSince, RequestID: last.RequestID}
	}
	return page, nil
}

func validUsageAuditQuery(query usageaudit.Query) bool {
	return query.Limit >= 1 && query.Limit <= usageaudit.MaximumPageLimit &&
		(query.After == nil || (!query.After.PendingSince.IsZero() && validUsageName(query.After.RequestID)))
}

func validUsageAuditFact(fact usageaudit.PendingFact) bool {
	return validUsageName(fact.RequestID) && validUsageName(fact.Model) && fact.ReservedMicroUSD >= 0 && !fact.PendingSince.IsZero()
}
