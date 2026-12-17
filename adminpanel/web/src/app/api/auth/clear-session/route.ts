import { NextResponse } from 'next/server';
import { ADMIN_LAST_ACTIVE_COOKIE } from '@/lib/auth/session';

export async function GET(request: Request) {
  const loginUrl = new URL('/login', request.url);
  const response = NextResponse.redirect(loginUrl);
  response.headers.set('Cache-Control', 'no-store, private');
  response.cookies.delete('accessToken');
  response.cookies.delete('refreshToken');
  response.cookies.delete(ADMIN_LAST_ACTIVE_COOKIE);
  return response;
}
