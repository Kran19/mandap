import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { touchAdminSessionActivity } from '@/lib/api/client';
import { NO_STORE_HEADERS } from '@/lib/api/config';
import { assertSameOrigin } from '@/lib/auth/origin-guard';

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json(
      { active: false },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const cookieStore = await cookies();
  const refreshToken = cookieStore.get('refreshToken')?.value;
  const accessToken = cookieStore.get('accessToken')?.value;

  if (!refreshToken && !accessToken) {
    return NextResponse.json(
      { active: false },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const result = await touchAdminSessionActivity();
  if (result === 'unauthorized') {
    return NextResponse.json(
      { active: false },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  if (result === 'unavailable') {
    return NextResponse.json(
      { active: false, retryable: true },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
  return NextResponse.json({ active: true }, { headers: NO_STORE_HEADERS });
}
