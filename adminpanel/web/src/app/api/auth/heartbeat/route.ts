import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { touchAdminSessionActivity } from '@/lib/api/client';
import { assertSameOrigin } from '@/lib/auth/origin-guard';

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ active: false }, { status: 403 });
  }

  const cookieStore = await cookies();
  const refreshToken = cookieStore.get('refreshToken')?.value;
  const accessToken = cookieStore.get('accessToken')?.value;

  if (!refreshToken && !accessToken) {
    return NextResponse.json({ active: false }, { status: 401 });
  }

  const active = await touchAdminSessionActivity();
  if (!active) {
    return NextResponse.json({ active: false }, { status: 401, headers: { 'Cache-Control': 'no-store, private' } });
  }
  return NextResponse.json({ active: true }, { headers: { 'Cache-Control': 'no-store, private' } });
}
