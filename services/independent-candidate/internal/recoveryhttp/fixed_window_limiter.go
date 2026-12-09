package recoveryhttp

import (
	"context"
	"crypto/sha256"
	"errors"
	"sync"
	"time"
)

var ErrLimiterCapacity = errors.New("recovery rate limiter capacity reached")

type fixedWindow struct {
	startedAt time.Time
	attempts  int
}

// FixedWindowLimiter is a bounded, process-local reference implementation of
// AttemptLimiter. Its mutex makes the admission decision atomic under races.
// Multi-instance deployments must inject a shared-store implementation with
// the same contract rather than treating this process-local state as global.
type FixedWindowLimiter struct {
	mu            sync.Mutex
	limit         int
	window        time.Duration
	maxPartitions int
	partitions    map[[sha256.Size]byte]fixedWindow
}

func NewFixedWindowLimiter(limit int, window time.Duration, maxPartitions int) (*FixedWindowLimiter, error) {
	if limit < 1 || window < time.Second || window > 24*time.Hour || maxPartitions < 1 {
		return nil, ErrInvalidConfiguration
	}
	return &FixedWindowLimiter{
		limit: limit, window: window, maxPartitions: maxPartitions,
		partitions: make(map[[sha256.Size]byte]fixedWindow),
	}, nil
}

func (limiter *FixedWindowLimiter) AllowRecoveryAttempt(ctx context.Context, partition [sha256.Size]byte, now time.Time) (LimitDecision, error) {
	if limiter == nil || partition == ([sha256.Size]byte{}) || now.IsZero() || ctx == nil || ctx.Err() != nil {
		return LimitDecision{}, ErrLimiterCapacity
	}
	now = now.UTC()
	limiter.mu.Lock()
	defer limiter.mu.Unlock()

	current, exists := limiter.partitions[partition]
	if exists && now.Before(current.startedAt) {
		return LimitDecision{}, ErrLimiterCapacity
	}
	if exists && !now.Before(current.startedAt) && now.Sub(current.startedAt) >= limiter.window {
		delete(limiter.partitions, partition)
		exists = false
	}
	if !exists {
		if len(limiter.partitions) >= limiter.maxPartitions {
			limiter.evictExpired(now)
		}
		if len(limiter.partitions) >= limiter.maxPartitions {
			return LimitDecision{}, ErrLimiterCapacity
		}
		limiter.partitions[partition] = fixedWindow{startedAt: now, attempts: 1}
		return LimitDecision{Allowed: true}, nil
	}
	if current.attempts >= limiter.limit {
		return LimitDecision{RetryAfter: limiter.window - now.Sub(current.startedAt)}, nil
	}
	current.attempts++
	limiter.partitions[partition] = current
	return LimitDecision{Allowed: true}, nil
}

func (limiter *FixedWindowLimiter) evictExpired(now time.Time) {
	for partition, current := range limiter.partitions {
		if !now.Before(current.startedAt) && now.Sub(current.startedAt) >= limiter.window {
			delete(limiter.partitions, partition)
		}
	}
}
