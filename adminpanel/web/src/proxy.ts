import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_IDLE_TIMEOUT_SECONDS,
  ADMIN_LAST_ACTIVE_COOKIE,
  buildUpdatedCookieHeader,
  decodeJwtPayload,
  hasValidUnexpiredJwtStructure,
  isJwtExpiredOrExpiring,
  refreshSessionTokens,
} from '@/lib/auth/session';

const API_URL = process.env.API_URL || 'http://localhost:3000';

// Protected routes require authentication
const isProtectedRoute = (path: string) => path.startsWith('/admin');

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

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  let rawAccessToken = request.cookies.get('accessToken')?.value;
  let rawRefreshToken = request.cookies.get('refreshToken')?.value;

  const hasValidAccess = hasValidUnexpiredJwtStructure(rawAccessToken);
  const hasValidRefresh = hasValidUnexpiredJwtStructure(rawRefreshToken);
  const hasActiveJwtSession = hasValidAccess || hasValidRefresh;
  const timedOut = hasActiveJwtSession && isIdleExpired(request, rawRefreshToken || rawAccessToken);
  let hasValidSessionToken = hasActiveJwtSession && !timedOut;
  let rotatedTokens: { accessToken: string; refreshToken: string } | null = null;

  // Proactively refresh expired/near-expired 15m accessTokens in middleware (writable cookies!)
  // before SSR Server Components render, preventing un-writable refresh-token rotation lockouts.
  if (
    isProtectedRoute(pathname) &&
    hasValidSessionToken &&
    hasValidRefresh &&
    rawRefreshToken &&
    isJwtExpiredOrExpiring(rawAccessToken, 2 * 60 * 1000)
  ) {
    const { tokens, authRejected } = await refreshSessionTokens(rawRefreshToken, API_URL);
    if (tokens) {
      rotatedTokens = tokens;
      rawAccessToken = tokens.accessToken;
      rawRefreshToken = tokens.refreshToken;
    } else if (authRejected && !hasValidAccess) {
      hasValidSessionToken = false;
    }
  }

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

  if (isProtectedRoute(pathname) && hasValidSessionToken) {
    const nowStr = String(Date.now());
    const isSecure =
      process.env.HTTPS_ENABLED === 'true' ||
      request.headers.get('x-forwarded-proto') === 'https';

    const requestHeaders = new Headers(request.headers);
    const cookieUpdates: Record<string, string> = {
      [ADMIN_LAST_ACTIVE_COOKIE]: nowStr,
    };
    if (rotatedTokens) {
      cookieUpdates.accessToken = rotatedTokens.accessToken;
      cookieUpdates.refreshToken = rotatedTokens.refreshToken;
    }
    requestHeaders.set(
      'cookie',
      buildUpdatedCookieHeader(request.headers.get('cookie'), cookieUpdates),
    );

    const response = NextResponse.next({
      request: { headers: requestHeaders },
    });

    if (rotatedTokens) {
      response.cookies.set('accessToken', rotatedTokens.accessToken, {
        httpOnly: true,
        secure: isSecure,
        sameSite: 'lax',
        path: '/',
        maxAge: ADMIN_IDLE_TIMEOUT_SECONDS,
      });
      response.cookies.set('refreshToken', rotatedTokens.refreshToken, {
        httpOnly: true,
        secure: isSecure,
        sameSite: 'lax',
        path: '/',
        maxAge: ADMIN_IDLE_TIMEOUT_SECONDS,
      });
    }

    response.cookies.set(ADMIN_LAST_ACTIVE_COOKIE, nowStr, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: '/',
      maxAge: ADMIN_IDLE_TIMEOUT_SECONDS,
    });
    return response;
  }

  return NextResponse.next();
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
