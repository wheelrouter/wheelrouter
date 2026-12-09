package usageledger

import "context"

// Repository is the atomic persistence contract for usage lifecycle facts.
// Implementations must preserve terminal records and exact-receipt idempotency.
type Repository interface {
	Reserve(context.Context, Reservation) (Record, error)
	Dispatch(context.Context, string, Dispatch) (Record, error)
	Release(context.Context, string) (Record, error)
	MarkAmbiguous(context.Context, string, string) (Record, error)
	Settle(context.Context, string, SettlementReceipt) (Record, error)
	Get(context.Context, string) (Record, error)
}

// Service keeps callers independent from the concrete durable repository.
type Service struct{ repository Repository }

func NewService(repository Repository) (*Service, error) {
	if repository == nil {
		return nil, ErrInvalidConfiguration
	}
	return &Service{repository: repository}, nil
}

func (service *Service) Reserve(ctx context.Context, value Reservation) (Record, error) {
	if service == nil || service.repository == nil {
		return Record{}, ErrInvalidConfiguration
	}
	return service.repository.Reserve(ctx, value)
}

func (service *Service) Dispatch(ctx context.Context, requestID string, value Dispatch) (Record, error) {
	if service == nil || service.repository == nil {
		return Record{}, ErrInvalidConfiguration
	}
	return service.repository.Dispatch(ctx, requestID, value)
}

func (service *Service) Release(ctx context.Context, requestID string) (Record, error) {
	if service == nil || service.repository == nil {
		return Record{}, ErrInvalidConfiguration
	}
	return service.repository.Release(ctx, requestID)
}

func (service *Service) MarkAmbiguous(ctx context.Context, requestID, attemptID string) (Record, error) {
	if service == nil || service.repository == nil {
		return Record{}, ErrInvalidConfiguration
	}
	return service.repository.MarkAmbiguous(ctx, requestID, attemptID)
}

func (service *Service) Settle(ctx context.Context, requestID string, receipt SettlementReceipt) (Record, error) {
	if service == nil || service.repository == nil {
		return Record{}, ErrInvalidConfiguration
	}
	return service.repository.Settle(ctx, requestID, receipt)
}

func (service *Service) Get(ctx context.Context, requestID string) (Record, error) {
	if service == nil || service.repository == nil {
		return Record{}, ErrInvalidConfiguration
	}
	return service.repository.Get(ctx, requestID)
}

var _ Repository = (*Ledger)(nil)
