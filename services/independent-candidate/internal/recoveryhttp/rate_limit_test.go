package recoveryhttp

import (
	"context"
	"crypto/sha256"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type limiterStub struct {
	decision LimitDecision
	err      error
	digest   [sha256.Size]byte
	calls    int
}

func (limiter *limiterStub) AllowRecoveryAttempt(_ context.Context, digest [sha256.Size]byte, _ time.Time) (LimitDecision, error) {
	limiter.calls++
	limiter.digest = digest
	return limiter.decision, limiter.err
}

func TestRateLimitedRecoveryRejectsBeforeCredentialExchange(t *testing.T) {
	manager := &exchangeManagerStub{}
	limiter := &limiterStub{decision: LimitDecision{RetryAfter: 1500 * time.Millisecond}}
	resolver := PartitionResolverFunc(func(*http.Request) (string, error) { return "trusted-ingress-partition-7", nil })
	handler, err := NewRateLimitedHandler(manager, resolver, limiter)
	if err != nil {
		t.Fatal(err)
	}
	handler.now = func() time.Time { return time.Date(2026, 9, 22, 15, 0, 0, 0, time.UTC) }

	request := httptest.NewRequest(http.MethodPost, Path, strings.NewReader(`{"token":"wrr_rec_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi01234567"}`))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusTooManyRequests || response.Header().Get("Retry-After") != "2" {
		t.Fatalf("status=%d retry-after=%q body=%q", response.Code, response.Header().Get("Retry-After"), response.Body.String())
	}
	if response.Body.String() != "{\"error\":{\"code\":\"rate_limited\",\"message\":\"Too many requests\"}}\n" || response.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("unsafe rate-limit response: headers=%v body=%q", response.Header(), response.Body.String())
	}
	if manager.calls != 0 || limiter.calls != 1 {
		t.Fatalf("manager=%d limiter=%d", manager.calls, limiter.calls)
	}
	wantDigest := sha256.Sum256([]byte("trusted-ingress-partition-7"))
	if limiter.digest != wantDigest {
		t.Fatal("raw partition was not converted to the stable one-way limiter key")
	}
}

func TestRateLimitedRecoveryCountsMalformedRequestsBeforeParsing(t *testing.T) {
	manager := &exchangeManagerStub{}
	limiter, err := NewFixedWindowLimiter(1, time.Minute, 10)
	if err != nil {
		t.Fatal(err)
	}
	handler, err := NewRateLimitedHandler(manager, PartitionResolverFunc(func(*http.Request) (string, error) {
		return "source-a", nil
	}), limiter)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 9, 22, 15, 0, 0, 0, time.UTC)
	handler.now = func() time.Time { return now }

	malformed := httptest.NewRequest(http.MethodPost, Path, strings.NewReader(`{"token":`))
	malformed.Header.Set("Content-Type", "application/json")
	first := httptest.NewRecorder()
	handler.ServeHTTP(first, malformed)
	if first.Code != http.StatusUnauthorized {
		t.Fatalf("malformed status=%d", first.Code)
	}

	valid := httptest.NewRequest(http.MethodPost, Path, strings.NewReader(`{"token":"wrr_rec_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi01234567"}`))
	valid.Header.Set("Content-Type", "application/json")
	second := httptest.NewRecorder()
	handler.ServeHTTP(second, valid)
	if second.Code != http.StatusTooManyRequests || manager.calls != 0 {
		t.Fatalf("second status=%d manager calls=%d", second.Code, manager.calls)
	}
}

func TestRateLimitedRecoveryFailsClosedOnResolverLimiterAndInvalidDecision(t *testing.T) {
	tests := []struct {
		name     string
		resolver PartitionResolverFunc
		limiter  *limiterStub
	}{
		{name: "resolver error", resolver: func(*http.Request) (string, error) { return "", errors.New("private resolver detail") }, limiter: &limiterStub{}},
		{name: "invalid partition", resolver: func(*http.Request) (string, error) { return " source ", nil }, limiter: &limiterStub{}},
		{name: "limiter error", resolver: func(*http.Request) (string, error) { return "source", nil }, limiter: &limiterStub{err: errors.New("private store detail")}},
		{name: "invalid allow", resolver: func(*http.Request) (string, error) { return "source", nil }, limiter: &limiterStub{decision: LimitDecision{Allowed: true, RetryAfter: time.Second}}},
		{name: "invalid deny", resolver: func(*http.Request) (string, error) { return "source", nil }, limiter: &limiterStub{decision: LimitDecision{Allowed: false}}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			manager := &exchangeManagerStub{}
			handler, err := NewRateLimitedHandler(manager, test.resolver, test.limiter)
			if err != nil {
				t.Fatal(err)
			}
			request := httptest.NewRequest(http.MethodPost, Path, strings.NewReader(`{}`))
			request.Header.Set("Content-Type", "application/json")
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != http.StatusServiceUnavailable || strings.Contains(response.Body.String(), "private") || manager.calls != 0 {
				t.Fatalf("status=%d body=%q manager=%d", response.Code, response.Body.String(), manager.calls)
			}
		})
	}
}

func TestFixedWindowLimiterIsAtomicBoundedAndResetsAtExactBoundary(t *testing.T) {
	limiter, err := NewFixedWindowLimiter(7, time.Minute, 2)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 9, 22, 15, 0, 0, 0, time.UTC)
	partition := sha256.Sum256([]byte("partition-a"))
	const attempts = 64
	var allowed atomic.Int64
	var denied atomic.Int64
	var failures atomic.Int64
	var group sync.WaitGroup
	for index := 0; index < attempts; index++ {
		group.Add(1)
		go func() {
			defer group.Done()
			decision, allowErr := limiter.AllowRecoveryAttempt(context.Background(), partition, now)
			switch {
			case allowErr != nil:
				failures.Add(1)
			case decision.Allowed:
				allowed.Add(1)
			case decision.RetryAfter == time.Minute:
				denied.Add(1)
			default:
				failures.Add(1)
			}
		}()
	}
	group.Wait()
	if allowed.Load() != 7 || denied.Load() != attempts-7 || failures.Load() != 0 {
		t.Fatalf("allowed=%d denied=%d failures=%d", allowed.Load(), denied.Load(), failures.Load())
	}
	reset, err := limiter.AllowRecoveryAttempt(context.Background(), partition, now.Add(time.Minute))
	if err != nil || !reset.Allowed || reset.RetryAfter != 0 {
		t.Fatalf("exact-boundary reset=%#v error=%v", reset, err)
	}

	other := sha256.Sum256([]byte("partition-b"))
	if decision, err := limiter.AllowRecoveryAttempt(context.Background(), other, now.Add(time.Minute)); err != nil || !decision.Allowed {
		t.Fatalf("independent partition=%#v error=%v", decision, err)
	}
	third := sha256.Sum256([]byte("partition-c"))
	if _, err := limiter.AllowRecoveryAttempt(context.Background(), third, now.Add(time.Minute)); !errors.Is(err, ErrLimiterCapacity) {
		t.Fatalf("capacity error=%v", err)
	}
	if decision, err := limiter.AllowRecoveryAttempt(context.Background(), third, now.Add(2*time.Minute)); err != nil || !decision.Allowed {
		t.Fatalf("expired eviction decision=%#v error=%v", decision, err)
	}
	if _, err := limiter.AllowRecoveryAttempt(context.Background(), third, now); !errors.Is(err, ErrLimiterCapacity) {
		t.Fatalf("backward clock error=%v", err)
	}
	cancelled, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := limiter.AllowRecoveryAttempt(cancelled, third, now.Add(2*time.Minute)); !errors.Is(err, ErrLimiterCapacity) {
		t.Fatalf("cancelled context error=%v", err)
	}
}

func TestRateLimiterConstructorsRejectUnsafeConfiguration(t *testing.T) {
	manager := &exchangeManagerStub{}
	resolver := PartitionResolverFunc(func(*http.Request) (string, error) { return "source", nil })
	limiter, _ := NewFixedWindowLimiter(1, time.Minute, 1)
	for _, construct := range []func() error{
		func() error { _, err := NewRateLimitedHandler(nil, resolver, limiter); return err },
		func() error { _, err := NewRateLimitedHandler(manager, nil, limiter); return err },
		func() error { _, err := NewRateLimitedHandler(manager, resolver, nil); return err },
		func() error { _, err := NewFixedWindowLimiter(0, time.Minute, 1); return err },
		func() error { _, err := NewFixedWindowLimiter(1, time.Millisecond, 1); return err },
		func() error { _, err := NewFixedWindowLimiter(1, time.Minute, 0); return err },
	} {
		if err := construct(); !errors.Is(err, ErrInvalidConfiguration) {
			t.Fatalf("constructor error=%v", err)
		}
	}
}
