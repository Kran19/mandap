import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_LAST_ACTIVE_COOKIE,
  buildUpdatedCookieHeader,
  decodeJwtPayload,
  hasValidUnexpiredJwtStructure,
  isAdminIdleExpired,
  isCookieSecure,
  isJwtExpiredOrExpiring,
  refreshSessionTokens,
} from '@/lib/auth/session';

const API_URL = process.env.API_URL || 'http://localhost:3000';

// Protected routes require authentication
const isProtectedRoute = (path: string) => path.startsWith('/admin');

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  let rawAccessToken = request.cookies.get('accessToken')?.value;
  let rawRefreshToken = request.cookies.get('refreshToken')?.value;

  const hasValidAccess = hasValidUnexpiredJwtStructure(rawAccessToken);
  const hasValidRefresh = hasValidUnexpiredJwtStructure(rawRefreshToken);
  const hasActiveJwtSession = hasValidAccess || hasValidRefresh;
  const timedOut =
    hasActiveJwtSession &&
    isAdminIdleExpired(
      request.cookies.get(ADMIN_LAST_ACTIVE_COOKIE)?.value,
      rawRefreshToken || rawAccessToken,
    );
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
    url.search = '';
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
    url.search = '';
    return NextResponse.redirect(url);
  }

  if (isProtectedRoute(pathname) && hasValidSessionToken) {
    const rawLastActive = request.cookies.get(ADMIN_LAST_ACTIVE_COOKIE)?.value;
    const parsedLastActive = rawLastActive ? Number(rawLastActive) : NaN;
    const hasExistingLastActive = Number.isFinite(parsedLastActive) && parsedLastActive > 0;

    if (!rotatedTokens && hasExistingLastActive) {
      return NextResponse.next();
    }

    const fallbackPayload = decodeJwtPayload(rawRefreshToken || rawAccessToken);
    const fallbackStartMs =
      fallbackPayload && typeof fallbackPayload.iat === 'number' && Number.isFinite(fallbackPayload.iat)
        ? fallbackPayload.iat * 1000
        : Date.now();
    const sessionStartMs = hasExistingLastActive ? parsedLastActive : fallbackStartMs;
    const remainingSeconds = Math.max(
      1,
      Math.ceil((ADMIN_IDLE_TIMEOUT_MS - (Date.now() - sessionStartMs)) / 1000),
    );
    const isSecure = isCookieSecure(request.headers.get('x-forwarded-proto'));

    const requestHeaders = new Headers(request.headers);
    const cookieUpdates: Record<string, string> = {};
    if (!hasExistingLastActive) {
      cookieUpdates[ADMIN_LAST_ACTIVE_COOKIE] = String(sessionStartMs);
    }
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
        maxAge: remainingSeconds,
      });
      response.cookies.set('refreshToken', rotatedTokens.refreshToken, {
        httpOnly: true,
        secure: isSecure,
        sameSite: 'lax',
        path: '/',
        maxAge: remainingSeconds,
      });
    }

    if (!hasExistingLastActive) {
      response.cookies.set(ADMIN_LAST_ACTIVE_COOKIE, String(sessionStartMs), {
        httpOnly: true,
        secure: isSecure,
        sameSite: 'lax',
        path: '/',
        maxAge: remainingSeconds,
      });
    }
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
