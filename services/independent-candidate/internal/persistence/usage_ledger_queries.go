package persistence

import (
	"context"
	"database/sql"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/usageledger"
)

const listUsageRecordsSQL = `
SELECT ` + usageLedgerColumns + `
FROM independent_candidate_identity.usage_ledger_records
WHERE subject_id = $1
ORDER BY created_at DESC, request_id DESC
LIMIT $2`

const listUsageRecordsAfterSQL = `
SELECT ` + usageLedgerColumns + `
FROM independent_candidate_identity.usage_ledger_records
WHERE subject_id = $1
  AND (created_at, request_id) < ($2, $3)
ORDER BY created_at DESC, request_id DESC
LIMIT $4`

const findOwnedUsageRecordSQL = `
SELECT ` + usageLedgerColumns + `
FROM independent_candidate_identity.usage_ledger_records
WHERE subject_id = $1 AND request_id = $2`

var _ usageledger.OwnerReader = (*PostgresUsageLedgerRepository)(nil)

func (repository *PostgresUsageLedgerRepository) ListBySubject(ctx context.Context, subjectID identity.SubjectID, query usageledger.ListQuery) (usageledger.Page, error) {
	if repository == nil || repository.db == nil || ctx == nil || ctx.Err() != nil || !validUsageSubject(subjectID) || !validUsageListQuery(query) {
		return usageledger.Page{}, usageledger.ErrInvalidInput
	}
	rowLimit := query.Limit + 1
	var (
		rows *sql.Rows
		err  error
	)
	if query.After == nil {
		rows, err = repository.db.QueryContext(ctx, listUsageRecordsSQL, string(subjectID), rowLimit)
	} else {
		rows, err = repository.db.QueryContext(ctx, listUsageRecordsAfterSQL,
			string(subjectID), query.After.CreatedAt.UTC(), query.After.RequestID, rowLimit,
		)
	}
	if err != nil {
		return usageledger.Page{}, ErrRepositoryUnavailable
	}
	defer rows.Close()

	records := make([]usageledger.Record, 0, rowLimit)
	for rows.Next() {
		record, scanErr := scanUsageRecord(rows)
		if scanErr != nil || record.SubjectID != subjectID {
			return usageledger.Page{}, ErrRepositoryUnavailable
		}
		records = append(records, record)
	}
	if rows.Err() != nil {
		return usageledger.Page{}, ErrRepositoryUnavailable
	}
	page := usageledger.Page{Records: records}
	if len(records) > query.Limit {
		page.Records = records[:query.Limit]
		last := page.Records[len(page.Records)-1]
		page.Next = &usageledger.ListCursor{CreatedAt: last.CreatedAt, RequestID: last.RequestID}
	}
	return page, nil
}

func (repository *PostgresUsageLedgerRepository) GetBySubject(ctx context.Context, subjectID identity.SubjectID, requestID string) (usageledger.Record, error) {
	if repository == nil || repository.db == nil || ctx == nil || ctx.Err() != nil || !validUsageSubject(subjectID) || !validUsageName(requestID) {
		return usageledger.Record{}, usageledger.ErrInvalidInput
	}
	return scanUsageRecord(repository.db.QueryRowContext(ctx, findOwnedUsageRecordSQL, string(subjectID), requestID))
}

func validUsageListQuery(query usageledger.ListQuery) bool {
	if query.Limit < 1 || query.Limit > usageledger.MaximumListLimit {
		return false
	}
	return query.After == nil || (!query.After.CreatedAt.IsZero() && validUsageName(query.After.RequestID))
}

func validUsageSubject(subjectID identity.SubjectID) bool {
	parsed, err := identity.ParseSubjectID(string(subjectID))
	return err == nil && parsed == subjectID
}
