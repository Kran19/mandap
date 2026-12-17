import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_LAST_ACTIVE_COOKIE,
  buildUpdatedCookieHeader,
  decodeJwtPayload,
  hasConsistentJwtSubjects,
  hasValidUnexpiredJwtStructure,
  isCookieSecure,
  isJwtExpiredOrExpiring,
  refreshSessionTokens,
  verifyAdminLastActive,
} from '@/lib/auth/session';
import { API_URL } from '@/lib/api/config';
import { extractClientForwardHeaders } from '@/lib/api/forward-headers';

// Protected routes require authentication
const isProtectedRoute = (path: string) => path === '/admin' || path.startsWith('/admin/');

function createSafeRedirect(targetPath: string, reason?: string): NextResponse {
  const pathWithQuery = reason
    ? `${targetPath}?reason=${encodeURIComponent(reason)}`
    : targetPath;
  const appOrigin = process.env.APP_ORIGIN?.trim();
  if (appOrigin) {
    try {
      const destination = new URL(pathWithQuery, appOrigin);
      const response = NextResponse.redirect(destination);
      response.headers.set('Cache-Control', 'no-store, private');
      return response;
    } catch {
      // Fall back to relative Location redirect if APP_ORIGIN is malformed
    }
  }
  return new NextResponse(null, {
    status: 307,
    headers: {
      Location: pathWithQuery,
      'Cache-Control': 'no-store, private',
    },
  });
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  let rawAccessToken = request.cookies.get('accessToken')?.value;
  let rawRefreshToken = request.cookies.get('refreshToken')?.value;
  const rawLastActive = request.cookies.get(ADMIN_LAST_ACTIVE_COOKIE)?.value;

  const hasValidAccess = hasValidUnexpiredJwtStructure(rawAccessToken);
  const hasValidRefresh = hasValidUnexpiredJwtStructure(rawRefreshToken);
  const subjectsConsistent = hasConsistentJwtSubjects(rawAccessToken, rawRefreshToken);
  const hasActiveJwtSession = (hasValidAccess || hasValidRefresh) && subjectsConsistent;

  const initialSubject = decodeJwtPayload(rawRefreshToken || rawAccessToken)?.sub;
  let verifiedLastActive =
    hasActiveJwtSession && initialSubject
      ? await verifyAdminLastActive(rawLastActive, initialSubject)
      : null;

  const timedOut =
    hasActiveJwtSession &&
    (verifiedLastActive === null || Date.now() - verifiedLastActive > ADMIN_IDLE_TIMEOUT_MS);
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
    const forwardedHeaders = extractClientForwardHeaders(request.headers);
    const { tokens, authRejected } = await refreshSessionTokens(
      rawRefreshToken,
      API_URL,
      forwardedHeaders,
    );
    if (tokens) {
      rotatedTokens = tokens;
      rawAccessToken = tokens.accessToken;
      rawRefreshToken = tokens.refreshToken;
      const rotatedSubject = decodeJwtPayload(rawRefreshToken || rawAccessToken)?.sub;
      if (rotatedSubject !== initialSubject) {
        verifiedLastActive = await verifyAdminLastActive(rawLastActive, rotatedSubject);
      }
    } else if (authRejected && !hasValidAccess) {
      hasValidSessionToken = false;
    }
  }

  if (isProtectedRoute(pathname) && !hasValidSessionToken) {
    const response = createSafeRedirect('/login', timedOut ? 'session_timeout' : undefined);
    if (rawAccessToken) response.cookies.delete('accessToken');
    if (rawRefreshToken) response.cookies.delete('refreshToken');
    response.cookies.delete(ADMIN_LAST_ACTIVE_COOKIE);
    return response;
  }

  // Prevent authenticated users from visiting the login page
  if (pathname === '/login' && hasValidSessionToken) {
    return createSafeRedirect('/admin');
  }

  if (isProtectedRoute(pathname) && hasValidSessionToken) {
    if (!rotatedTokens && verifiedLastActive !== null) {
      return NextResponse.next();
    }

    if (verifiedLastActive === null) {
      const response = createSafeRedirect('/login', 'session_timeout');
      response.cookies.delete('accessToken');
      response.cookies.delete('refreshToken');
      response.cookies.delete(ADMIN_LAST_ACTIVE_COOKIE);
      return response;
    }

    const remainingSeconds = Math.max(
      1,
      Math.ceil((ADMIN_IDLE_TIMEOUT_MS - (Date.now() - verifiedLastActive)) / 1000),
    );
    const isSecure = isCookieSecure(request.headers.get('x-forwarded-proto'));

    const requestHeaders = new Headers(request.headers);
    const cookieUpdates: Record<string, string> = {};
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
