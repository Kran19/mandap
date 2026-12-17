function sanitizeHeaderValue(raw: string | null, maxLen: number): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[\r\n]+/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLen);
}

/**
 * Extracts client IP and User-Agent headers from an incoming browser request
 * so the backend API receives accurate actor attribution and per-client rate limiting.
 */
export function extractClientForwardHeaders(sourceHeaders: {
  get(name: string): string | null;
}): Record<string, string> {
  const forwarded: Record<string, string> = {};

  const xff = sanitizeHeaderValue(sourceHeaders.get('x-forwarded-for'), 256);
  const xRealIp = sanitizeHeaderValue(sourceHeaders.get('x-real-ip'), 64);
  if (xff) {
    forwarded['X-Forwarded-For'] = xff;
  } else if (xRealIp) {
    forwarded['X-Forwarded-For'] = xRealIp;
  }

  if (xRealIp) {
    forwarded['X-Real-IP'] = xRealIp;
  }

  const ua = sanitizeHeaderValue(sourceHeaders.get('user-agent'), 255);
  if (ua) {
    forwarded['User-Agent'] = ua;
  }

  return forwarded;
}
