type RateEntry = {
  count: number;
  resetAt: number;
};

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 10;

const globalForRateLimit = globalThis as unknown as {
  agentRunRateMap?: Map<string, RateEntry>;
};

const rateMap =
  globalForRateLimit.agentRunRateMap ?? new Map<string, RateEntry>();
if (process.env.NODE_ENV !== "production") {
  globalForRateLimit.agentRunRateMap = rateMap;
}

export function checkAgentRunRateLimit(ip: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const entry = rateMap.get(ip);

  if (!entry || now >= entry.resetAt) {
    rateMap.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.count >= MAX_REQUESTS_PER_WINDOW) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}
