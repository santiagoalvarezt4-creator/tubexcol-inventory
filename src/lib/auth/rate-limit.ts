/**
 * Limitador en memoria con ventana deslizante para frenar ataques de fuerza bruta
 * sobre el inicio de sesión (`loginAction`), rastreando intentos fallidos por correo e IP.
 */

const WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const MAX_FAILED_ATTEMPTS = 5;
const MAX_TRACKED_BUCKETS = 5000;

interface RateLimitStore {
  readonly attemptsByKey: Map<string, number[]>;
}

const globalForRateLimit = globalThis as {
  __tubexcolLoginRateLimit?: RateLimitStore;
};

function getStore(): RateLimitStore {
  if (!globalForRateLimit.__tubexcolLoginRateLimit) {
    globalForRateLimit.__tubexcolLoginRateLimit = {
      attemptsByKey: new Map<string, number[]>(),
    };
  }
  return globalForRateLimit.__tubexcolLoginRateLimit;
}

function pruneExpiredTimestamps(
  timestamps: readonly number[],
  now: number
): number[] {
  const cutoff = now - WINDOW_MS;
  return timestamps.filter((ts) => ts > cutoff);
}

function buildRateLimitKeys(
  normalizedEmail: string,
  clientIp: string
): readonly string[] {
  const safeIp = clientIp.trim().slice(0, 64) || "unknown";
  const safeEmail = normalizedEmail.trim().toLowerCase().slice(0, 254);
  return [`email:${safeEmail}`, `ip:${safeIp}`];
}

function evictStaleBucketsIfNeeded(store: RateLimitStore, now: number): void {
  if (store.attemptsByKey.size < MAX_TRACKED_BUCKETS) {
    return;
  }
  for (const [key, timestamps] of store.attemptsByKey.entries()) {
    const active = pruneExpiredTimestamps(timestamps, now);
    if (active.length === 0) {
      store.attemptsByKey.delete(key);
    } else {
      store.attemptsByKey.set(key, active);
    }
  }
  if (store.attemptsByKey.size >= MAX_TRACKED_BUCKETS) {
    const firstKey = store.attemptsByKey.keys().next().value;
    if (typeof firstKey === "string") {
      store.attemptsByKey.delete(firstKey);
    }
  }
}

export interface LoginRateLimitCheck {
  readonly allowed: boolean;
  readonly retryAfterMinutes: number;
}

export function checkLoginRateLimit(
  normalizedEmail: string,
  clientIp: string
): LoginRateLimitCheck {
  const now = Date.now();
  const store = getStore();
  const keys = buildRateLimitKeys(normalizedEmail, clientIp);

  let maxWaitMs = 0;

  for (const key of keys) {
    const existing = store.attemptsByKey.get(key);
    if (!existing || existing.length === 0) {
      continue;
    }

    const active = pruneExpiredTimestamps(existing, now);
    if (active.length === 0) {
      store.attemptsByKey.delete(key);
      continue;
    }

    store.attemptsByKey.set(key, active);

    if (active.length >= MAX_FAILED_ATTEMPTS) {
      const oldestInWindow = active[0] ?? now;
      const waitMs = Math.max(0, oldestInWindow + WINDOW_MS - now);
      if (waitMs > maxWaitMs) {
        maxWaitMs = waitMs;
      }
    }
  }

  if (maxWaitMs > 0) {
    return {
      allowed: false,
      retryAfterMinutes: Math.max(1, Math.ceil(maxWaitMs / 60000)),
    };
  }

  return { allowed: true, retryAfterMinutes: 0 };
}

export function recordFailedLoginAttempt(
  normalizedEmail: string,
  clientIp: string
): void {
  const now = Date.now();
  const store = getStore();
  evictStaleBucketsIfNeeded(store, now);

  const keys = buildRateLimitKeys(normalizedEmail, clientIp);
  for (const key of keys) {
    const active = pruneExpiredTimestamps(
      store.attemptsByKey.get(key) ?? [],
      now
    );
    active.push(now);
    store.attemptsByKey.set(key, active);
  }
}

export function clearFailedLoginAttempts(
  normalizedEmail: string,
  clientIp: string
): void {
  const store = getStore();
  const keys = buildRateLimitKeys(normalizedEmail, clientIp);
  for (const key of keys) {
    store.attemptsByKey.delete(key);
  }
}
