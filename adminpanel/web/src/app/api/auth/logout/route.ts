import { NextResponse } from 'next/server';
import { clearAuthCookies } from '@/lib/api/client';
import { assertSameOrigin } from '@/lib/auth/origin-guard';
import { invalidateCachedRefreshToken } from '@/lib/auth/session';
import { cookies } from 'next/headers';

const API_URL = process.env.API_URL || 'http://localhost:3000';

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ message: 'Invalid request origin.' }, { status: 403 });
  }

  try {
    const cookieStore = await cookies();
    const refreshToken = cookieStore.get('refreshToken')?.value;

    if (refreshToken) {
      invalidateCachedRefreshToken(refreshToken);
      try {
        await fetch(`${API_URL}/api/v1/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
          cache: 'no-store',
          signal: AbortSignal.timeout(5_000),
        });
      } catch {
        // Still clear local cookies even if backend call fails
      }
    }

    await clearAuthCookies();
    return NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store, private' } });
  } catch {
    await clearAuthCookies();
    return NextResponse.json(
      { message: 'Unable to complete sign-out.' },
      { status: 500, headers: { 'Cache-Control': 'no-store, private' } },
    );
  }
}
