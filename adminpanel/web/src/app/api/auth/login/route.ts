import { NextResponse } from 'next/server';
import { setAuthCookies } from '@/lib/api/client';
import { assertSameOrigin } from '@/lib/auth/origin-guard';

const API_URL = process.env.API_URL || 'http://localhost:3000';

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ message: 'Invalid request origin.' }, { status: 403 });
  }

  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return NextResponse.json({ message: 'Content-Type must be application/json.' }, { status: 415 });
  }

  try {
    const rawBody = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const email = typeof rawBody?.email === 'string' ? rawBody.email.trim() : '';
    const password = typeof rawBody?.password === 'string' ? rawBody.password : '';

    if (!email || !password) {
      return NextResponse.json({ message: 'Email and password are required.' }, { status: 400 });
    }

    const res = await fetch(`${API_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });

    const rawText = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      data = { message: res.ok ? 'Invalid response from authentication server.' : 'Authentication failed.' };
    }

    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    const accessToken = typeof data?.accessToken === 'string' ? data.accessToken : '';
    const refreshToken = typeof data?.refreshToken === 'string' ? data.refreshToken : '';

    if (data?.otpRequired || !accessToken || !refreshToken) {
      return NextResponse.json(
        { message: 'Administrator console requires direct password authentication.' },
        { status: 403 },
      );
    }

    const meRes = await fetch(`${API_URL}/api/v1/admin/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });

    const meData = meRes.ok
      ? ((await meRes.json().catch(() => null)) as { roles?: Array<{ isActive?: boolean }> } | null)
      : null;

    const hasActiveAdminRole =
      Boolean(meData?.roles && Array.isArray(meData.roles)) &&
      meData!.roles!.some((role) => role && role.isActive === true);

    if (!hasActiveAdminRole) {
      await fetch(`${API_URL}/api/v1/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      }).catch(() => {});
      return NextResponse.json(
        { message: 'Access denied. Administrator role is required.' },
        { status: 403, headers: { 'Cache-Control': 'no-store, private' } },
      );
    }

    // Set the cookies securely
    await setAuthCookies(accessToken, refreshToken);

    return NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store, private' } });
  } catch {
    return NextResponse.json({ message: 'Unable to process login request.' }, { status: 500 });
  }
}
