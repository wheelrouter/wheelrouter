// Package registration owns account registration application semantics for
// the independent candidate. It has no transport or concrete database work.
package registration

import (
	"context"
	"crypto/sha256"
	"errors"
	"strings"
	"time"

	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/accountregistration"
	"github.com/wheelrouter/wheelrouter/services/independent-candidate/internal/identity"
)

var (
	ErrInvalid     = errors.New("invalid registration input")
	ErrRejected    = errors.New("registration rejected")
	ErrConflict    = errors.New("registration idempotency conflict")
	ErrUnavailable = errors.New("registration unavailable")
)

// Attempt contains only one-way digests and a newly proposed PII-free
// subject. Repository implementations atomically consume the credential,
// create the subject, and persist the idempotency receipt.
type Attempt struct {
	CredentialDigest  [sha256.Size]byte
	IdempotencyDigest [sha256.Size]byte
	RequestDigest     [sha256.Size]byte
	Subject           identity.Subject
	RegisteredAt      time.Time
}

type RequestKey struct {
	IdempotencyDigest [sha256.Size]byte
	RequestDigest     [sha256.Size]byte
}

type Repository interface {
	FindReceipt(context.Context, RequestKey) (identity.SubjectSummary, bool, error)
	Register(context.Context, Attempt) (identity.SubjectSummary, error)
}

type subjectFactory func(time.Time) (identity.Subject, error)
type clock func() time.Time

type Service struct {
	repository Repository
	now        clock
	newSubject subjectFactory
}

var _ accountregistration.AccountRegistrar = (*Service)(nil)

func NewService(repository Repository) (*Service, error) {
	return newService(repository, time.Now, identity.CreateSubject)
}

func newService(repository Repository, now clock, newSubject subjectFactory) (*Service, error) {
	if repository == nil || now == nil || newSubject == nil {
		return nil, ErrInvalid
	}
	return &Service{repository: repository, now: now, newSubject: newSubject}, nil
}

func (service *Service) Register(ctx context.Context, request accountregistration.RegistrationRequest) (identity.SubjectSummary, error) {
	version := request.Version
	if version == "" {
		version = "v1"
	}
	if !validOpaque(request.Credential, 512) || !validOpaque(request.IdempotencyKey, 128) || version != "v1" {
		return identity.SubjectSummary{}, ErrRejected
	}
	credentialDigest := sha256.Sum256([]byte(request.Credential))
	idempotencyDigest := sha256.Sum256([]byte(request.IdempotencyKey))
	requestMaterial := make([]byte, 0, len("wheelrouter.registration.request.v1\x00")+sha256.Size+1+len(version))
	requestMaterial = append(requestMaterial, "wheelrouter.registration.request.v1\x00"...)
	requestMaterial = append(requestMaterial, credentialDigest[:]...)
	requestMaterial = append(requestMaterial, 0)
	requestMaterial = append(requestMaterial, version...)
	requestDigest := sha256.Sum256(requestMaterial)
	requestKey := RequestKey{IdempotencyDigest: idempotencyDigest, RequestDigest: requestDigest}
	replayed, found, err := service.repository.FindReceipt(ctx, requestKey)
	if err != nil {
		return identity.SubjectSummary{}, mapRepositoryError(err)
	}
	if found {
		if !validSummary(replayed) {
			return identity.SubjectSummary{}, ErrUnavailable
		}
		return replayed, nil
	}

	now := service.now()
	if now.IsZero() {
		return identity.SubjectSummary{}, ErrUnavailable
	}
	// PostgreSQL timestamptz has microsecond precision. Normalize before both
	// the first response and receipt persistence so a replay is byte-stable.
	now = now.UTC().Truncate(time.Microsecond)
	subject, err := service.newSubject(now.UTC())
	if err != nil {
		return identity.SubjectSummary{}, ErrUnavailable
	}
	summary, err := service.repository.Register(ctx, Attempt{
		CredentialDigest: credentialDigest, IdempotencyDigest: idempotencyDigest,
		RequestDigest: requestDigest, Subject: subject, RegisteredAt: now.UTC(),
	})
	if err != nil {
		return identity.SubjectSummary{}, mapRepositoryError(err)
	}
	if !validSummary(summary) {
		return identity.SubjectSummary{}, ErrUnavailable
	}
	return summary, nil
}

func mapRepositoryError(err error) error {
	switch {
	case errors.Is(err, ErrRejected):
		return ErrRejected
	case errors.Is(err, ErrConflict):
		return ErrConflict
	default:
		return ErrUnavailable
	}
}

func validOpaque(value string, maximum int) bool {
	if value == "" || len(value) > maximum || strings.TrimSpace(value) != value {
		return false
	}
	for _, character := range value {
		if character < 0x21 || character > 0x7e {
			return false
		}
	}
	return true
}

func validSummary(summary identity.SubjectSummary) bool {
	_, err := identity.ParseSubjectID(string(summary.ID))
	return err == nil && summary.Status == identity.SubjectActive && !summary.CreatedAt.IsZero() && summary.DisabledAt == nil
}
