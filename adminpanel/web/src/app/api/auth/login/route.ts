import { NextResponse } from 'next/server';
import { setAuthCookies } from '@/lib/api/client';
import { API_URL, NO_STORE_HEADERS, hasActiveAdminRole } from '@/lib/api/config';
import { extractClientForwardHeaders } from '@/lib/api/forward-headers';
import { assertSameOrigin } from '@/lib/auth/origin-guard';

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json(
      { message: 'Invalid request origin.' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return NextResponse.json(
      { message: 'Content-Type must be application/json.' },
      { status: 415, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const rawBody = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const email = typeof rawBody?.email === 'string' ? rawBody.email.trim() : '';
    const password = typeof rawBody?.password === 'string' ? rawBody.password : '';

    if (!email || !password) {
      return NextResponse.json(
        { message: 'Email and password are required.' },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    if (email.length > 254 || password.length > 128) {
      return NextResponse.json(
        { message: 'Email or password exceeds maximum length.' },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const clientHeaders = extractClientForwardHeaders(request.headers);

    const res = await fetch(`${API_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...clientHeaders,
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
      const safeMessage =
        typeof data.message === 'string' && data.message.trim()
          ? data.message
          : 'Authentication failed.';
      return NextResponse.json(
        { message: safeMessage },
        { status: res.status, headers: NO_STORE_HEADERS },
      );
    }

    const accessToken = typeof data?.accessToken === 'string' ? data.accessToken : '';
    const refreshToken = typeof data?.refreshToken === 'string' ? data.refreshToken : '';

    if (data?.otpRequired || !accessToken || !refreshToken) {
      return NextResponse.json(
        { message: 'Administrator console requires direct password authentication.' },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }

    const meRes = await fetch(`${API_URL}/api/v1/admin/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...clientHeaders,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });

    const meData = meRes.ok
      ? ((await meRes.json().catch(() => null)) as { roles?: Array<{ isActive?: boolean }> } | null)
      : null;

    if (!hasActiveAdminRole(meData?.roles)) {
      await fetch(`${API_URL}/api/v1/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          ...clientHeaders,
        },
        body: JSON.stringify({ refreshToken }),
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      }).catch(() => {});
      return NextResponse.json(
        { message: 'Access denied. Administrator role is required.' },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }

    // Set the cookies securely
    await setAuthCookies(accessToken, refreshToken);

    return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { message: 'Unable to process login request.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
