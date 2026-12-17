import { NextResponse } from 'next/server';
import { clearAuthCookies } from '@/lib/api/client';
import { extractClientForwardHeaders } from '@/lib/api/forward-headers';
import { assertSameOrigin } from '@/lib/auth/origin-guard';
import { invalidateCachedRefreshToken } from '@/lib/auth/session';
import { cookies } from 'next/headers';

const API_URL = process.env.API_URL || 'http://localhost:3000';
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, private' } as const;

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json(
      { message: 'Invalid request origin.' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const cookieStore = await cookies();
    const accessToken = cookieStore.get('accessToken')?.value;
    const refreshToken = cookieStore.get('refreshToken')?.value;
    const forwardedHeaders = extractClientForwardHeaders(request.headers);

    if (refreshToken || accessToken) {
      invalidateCachedRefreshToken(refreshToken);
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
        // Still clear local cookies even if backend call fails
      }
    }

    await clearAuthCookies();
    return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
  } catch {
    await clearAuthCookies();
    return NextResponse.json(
      { message: 'Unable to complete sign-out.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
