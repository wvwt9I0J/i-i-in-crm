package security

import (
	"sync"
	"time"
)

type RateLimiter struct {
	mu      sync.Mutex
	buckets map[string][]time.Time
	limit   int
	window  time.Duration
}

func NewRateLimiter(limit int, window time.Duration) *RateLimiter {
	return &RateLimiter{
		buckets: make(map[string][]time.Time),
		limit:   limit,
		window:  window,
	}
}

func (rl *RateLimiter) Allow(key string) bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := time.Now()
	cutoff := now.Add(-rl.window)

	times := rl.buckets[key]
	valid := times[:0]
	for _, t := range times {
		if t.After(cutoff) {
			valid = append(valid, t)
		}
	}

	if len(valid) >= rl.limit {
		rl.buckets[key] = valid
		return false
	}

	valid = append(valid, now)
	rl.buckets[key] = valid

	// Prevent unbounded map growth on long-running instances
	if len(rl.buckets) > 4096 {
		for k, v := range rl.buckets {
			if len(v) == 0 || v[len(v)-1].Before(cutoff) {
				delete(rl.buckets, k)
			}
		}
	}
	return true
}