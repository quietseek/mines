package server

import (
	"sync"
	"time"
)

type limitEntry struct {
	count int
	until time.Time
}

type RateLimiter struct {
	mu      sync.Mutex
	entries map[string]*limitEntry
}

func NewRateLimiter() *RateLimiter {
	return &RateLimiter{entries: make(map[string]*limitEntry)}
}

func (r *RateLimiter) Allow(key string, max int, window time.Duration) bool {
	now := time.Now()
	r.mu.Lock()
	defer r.mu.Unlock()
	e, ok := r.entries[key]
	if !ok || !e.until.After(now) {
		r.entries[key] = &limitEntry{count: 1, until: now.Add(window)}
		return true
	}
	e.count++
	return e.count <= max
}

func (r *RateLimiter) Sweep() {
	now := time.Now()
	r.mu.Lock()
	defer r.mu.Unlock()
	for k, v := range r.entries {
		if v.until.Before(now) {
			delete(r.entries, k)
		}
	}
}
