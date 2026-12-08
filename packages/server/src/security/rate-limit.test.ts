import { describe, it, expect } from 'vitest';
import { RateLimiter } from './rate-limit.js';

describe('RateLimiter', () => {
  const rule = { max: 2, windowMs: 1000 };

  it('allows up to max attempts in a window, then blocks', () => {
    const limiter = new RateLimiter();
    expect(limiter.hit('a', rule, 0).allowed).toBe(true);
    expect(limiter.hit('a', rule, 10).allowed).toBe(true);
    const blocked = limiter.hit('a', rule, 20);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(1);
  });

  it('counts keys separately and resets after the window', () => {
    const limiter = new RateLimiter();
    limiter.hit('a', rule, 0);
    limiter.hit('a', rule, 0);
    expect(limiter.hit('a', rule, 0).allowed).toBe(false);
    expect(limiter.hit('b', rule, 0).allowed).toBe(true);
    expect(limiter.hit('a', rule, 1001).allowed).toBe(true);
  });

  it('reset clears a key', () => {
    const limiter = new RateLimiter();
    limiter.hit('a', rule, 0);
    limiter.hit('a', rule, 0);
    limiter.reset('a');
    expect(limiter.hit('a', rule, 0).allowed).toBe(true);
  });
});
