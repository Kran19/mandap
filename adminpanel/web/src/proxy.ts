import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const ADMIN_IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000; // 2 hours
const ADMIN_IDLE_TIMEOUT_SECONDS = 2 * 60 * 60;
const ADMIN_LAST_ACTIVE_COOKIE = 'adminLastActive';

// Protected routes require authentication
const isProtectedRoute = (path: string) => path.startsWith('/admin');

function decodeJwtPayload(token: string | undefined): { exp?: number; iat?: number; sub?: string } | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const payload = JSON.parse(atob(padded)) as { exp?: number; iat?: number; sub?: string };
    if (!payload || typeof payload.sub !== 'string' || !payload.sub) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function hasValidUnexpiredJwtStructure(token: string | undefined): boolean {
  const payload = decodeJwtPayload(token);
  if (!payload) return false;
  if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
    return false;
  }
  return true;
}

function isIdleExpired(request: NextRequest, fallbackToken: string | undefined): boolean {
  const rawLastActive = request.cookies.get(ADMIN_LAST_ACTIVE_COOKIE)?.value;
  if (rawLastActive) {
    const lastActiveMs = Number(rawLastActive);
    if (!Number.isFinite(lastActiveMs)) return true;
    return Date.now() - lastActiveMs > ADMIN_IDLE_TIMEOUT_MS;
  }

  // Fallback for sessions created prior to adminLastActive cookie rollout
  const payload = decodeJwtPayload(fallbackToken);
  if (payload && typeof payload.iat === 'number') {
    return Date.now() - payload.iat * 1000 > ADMIN_IDLE_TIMEOUT_MS;
  }
  return false;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const rawAccessToken = request.cookies.get('accessToken')?.value;
  const rawRefreshToken = request.cookies.get('refreshToken')?.value;

  const hasValidAccess = hasValidUnexpiredJwtStructure(rawAccessToken);
  const hasValidRefresh = hasValidUnexpiredJwtStructure(rawRefreshToken);
  const hasActiveJwtSession = hasValidAccess || hasValidRefresh;
  const timedOut = hasActiveJwtSession && isIdleExpired(request, rawRefreshToken || rawAccessToken);
  const hasValidSessionToken = hasActiveJwtSession && !timedOut;

  if (isProtectedRoute(pathname) && !hasValidSessionToken) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    if (timedOut) {
      url.searchParams.set('reason', 'session_timeout');
    }
    const response = NextResponse.redirect(url);
    if (rawAccessToken) response.cookies.delete('accessToken');
    if (rawRefreshToken) response.cookies.delete('refreshToken');
    response.cookies.delete(ADMIN_LAST_ACTIVE_COOKIE);
    return response;
  }

  // Prevent authenticated users from visiting the login page
  if (pathname === '/login' && hasValidSessionToken) {
    const url = request.nextUrl.clone();
    url.pathname = '/admin';
    return NextResponse.redirect(url);
  }

  const response = NextResponse.next();
  if (isProtectedRoute(pathname) && hasValidSessionToken) {
    const isSecure = process.env.HTTPS_ENABLED === 'true';
    response.cookies.set(ADMIN_LAST_ACTIVE_COOKIE, String(Date.now()), {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: '/',
      maxAge: ADMIN_IDLE_TIMEOUT_SECONDS,
    });
  }
  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!api|_next/static|_next/image|favicon.ico).*)',
  ],
};
