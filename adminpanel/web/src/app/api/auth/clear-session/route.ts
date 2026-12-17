import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { API_URL, NO_STORE_HEADERS } from '@/lib/api/config';
import { extractClientForwardHeaders } from '@/lib/api/forward-headers';
import {
  ADMIN_LAST_ACTIVE_COOKIE,
  decodeJwtPayload,
  invalidateCachedRefreshToken,
  verifyClearSessionToken,
} from '@/lib/auth/session';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get('t');

  const cookieStore = await cookies();
  const accessToken = cookieStore.get('accessToken')?.value;
  const refreshToken = cookieStore.get('refreshToken')?.value;
  const subject = decodeJwtPayload(refreshToken || accessToken)?.sub;

  const validSubjectToken = subject ? await verifyClearSessionToken(token, subject) : false;
  const validAnonToken = !subject ? await verifyClearSessionToken(token) : false;

  if (!validSubjectToken && !validAnonToken) {
    return NextResponse.json(
      { message: 'Forbidden.' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  if (refreshToken || accessToken) {
    invalidateCachedRefreshToken(refreshToken);
    const forwardedHeaders = extractClientForwardHeaders(request.headers);
    try {
      await fetch(`${API_URL}/api/v1/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          ...forwardedHeaders,
        },
        body: JSON.stringify({ refreshToken: refreshToken ?? '' }),
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      // Clear local cookies even if backend call fails
    }
  }

  const response = new NextResponse(null, {
    status: 307,
    headers: {
      Location: '/login',
      ...NO_STORE_HEADERS,
    },
  });
  response.cookies.delete('accessToken');
  response.cookies.delete('refreshToken');
  response.cookies.delete(ADMIN_LAST_ACTIVE_COOKIE);
  return response;
}
