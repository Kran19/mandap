import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { touchAdminSessionActivity } from '@/lib/api/client';

export async function POST() {
  const cookieStore = await cookies();
  const refreshToken = cookieStore.get('refreshToken')?.value;
  const accessToken = cookieStore.get('accessToken')?.value;

  if (!refreshToken && !accessToken) {
    return NextResponse.json({ active: false }, { status: 401 });
  }

  const active = await touchAdminSessionActivity();
  if (!active) {
    return NextResponse.json({ active: false }, { status: 401 });
  }
  return NextResponse.json({ active: true });
}
