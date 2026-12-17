export function assertSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');

  const resolveExpectedOrigin = (): string | null => {
    const configuredOrigin = process.env.APP_ORIGIN?.trim();
    if (configuredOrigin) {
      try {
        return new URL(configuredOrigin).origin.toLowerCase();
      } catch {
        return null;
      }
    }

    const useForwardedHost = process.env.TRUST_X_FORWARDED_HOST === 'true';
    const rawHost = useForwardedHost
      ? request.headers.get('x-forwarded-host') || request.headers.get('host')
      : request.headers.get('host');
    const host = rawHost ? rawHost.split(',')[0].trim().toLowerCase() : '';
    if (!host) return null;

    const rawProto = useForwardedHost
      ? request.headers.get('x-forwarded-proto')?.split(',')[0].trim().toLowerCase()
      : undefined;
    let proto = rawProto === 'http' || rawProto === 'https' ? rawProto : '';
    if (!proto) {
      try {
        proto = new URL(request.url).protocol.replace(/:$/, '').toLowerCase();
      } catch {
        proto = process.env.HTTPS_ENABLED === 'true' ? 'https' : 'http';
      }
    }

    try {
      return new URL(`${proto}://${host}`).origin.toLowerCase();
    } catch {
      return null;
    }
  };

  const expectedOrigin = resolveExpectedOrigin();
  if (!expectedOrigin) {
    return false;
  }

  const normalizeOrigin = (rawUrl: string): string | null => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }
      return parsed.origin.toLowerCase();
    } catch {
      return null;
    }
  };

  if (origin) {
    return normalizeOrigin(origin) === expectedOrigin;
  }

  if (referer) {
    return normalizeOrigin(referer) === expectedOrigin;
  }

  // Require an explicit Origin or Referer on browser state-changing requests
  return false;
}
