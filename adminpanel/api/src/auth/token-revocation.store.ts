const MAX_LOCAL_REVOCATION_ENTRIES = 5000;

/**
 * Bounded process-local fallback revocation cache used alongside Redis so
 * transient Redis disconnects do not silently fail open on this API instance.
 */
class TokenRevocationFallbackStore {
  private readonly revokedJtis = new Map<string, number>();
  private readonly userRevokedBeforeSec = new Map<string, { cutoffSec: number; expiresAtMs: number }>();

  private pruneMap<V extends { expiresAtMs?: number } | number>(map: Map<string, V>) {
    const now = Date.now();
    for (const [k, v] of map.entries()) {
      const exp = typeof v === 'number' ? v : (v.expiresAtMs ?? 0);
      if (exp <= now) map.delete(k);
    }
    while (map.size >= MAX_LOCAL_REVOCATION_ENTRIES) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
  }

  markJtiRevoked(jti: string, ttlSeconds: number) {
    if (!jti || ttlSeconds <= 0) return;
    if (this.revokedJtis.size >= MAX_LOCAL_REVOCATION_ENTRIES) {
      this.pruneMap(this.revokedJtis);
    }
    this.revokedJtis.set(jti, Date.now() + ttlSeconds * 1000);
  }

  isJtiRevoked(jti?: string): boolean {
    if (!jti) return false;
    const expiresAt = this.revokedJtis.get(jti);
    if (expiresAt === undefined) return false;
    if (expiresAt <= Date.now()) {
      this.revokedJtis.delete(jti);
      return false;
    }
    return true;
  }

  markUserTokensRevokedBefore(userId: string, cutoffSec: number, ttlSeconds: number = 86400) {
    if (!userId || ttlSeconds <= 0) return;
    if (this.userRevokedBeforeSec.size >= MAX_LOCAL_REVOCATION_ENTRIES) {
      this.pruneMap(this.userRevokedBeforeSec);
    }
    this.userRevokedBeforeSec.set(userId, {
      cutoffSec,
      expiresAtMs: Date.now() + ttlSeconds * 1000,
    });
  }

  getUserRevokedBeforeSec(userId: string): number | null {
    const entry = this.userRevokedBeforeSec.get(userId);
    if (!entry) return null;
    if (entry.expiresAtMs <= Date.now()) {
      this.userRevokedBeforeSec.delete(userId);
      return null;
    }
    return entry.cutoffSec;
  }
}

export const localRevocationFallback = new TokenRevocationFallbackStore();
