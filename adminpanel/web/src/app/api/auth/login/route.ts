import { NextResponse } from 'next/server';
import { setAuthCookies } from '@/lib/api/client';

const API_URL = process.env.API_URL || 'http://localhost:3000';

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const res = await fetch(`${API_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data = await res.json();

    if (!res.ok) {
      return NextResponse.json(data, { status: res.status });
    }

    if (data?.otpRequired || !data?.accessToken || !data?.refreshToken) {
      return NextResponse.json(
        { message: 'Administrator console requires direct password authentication.' },
        { status: 403 },
      );
    }

    const meRes = await fetch(`${API_URL}/api/v1/admin/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${data.accessToken}`,
      },
      cache: 'no-store',
    });

    const meData = meRes.ok
      ? ((await meRes.json().catch(() => null)) as { roles?: Array<{ isActive?: boolean }> } | null)
      : null;

    const hasActiveAdminRole =
      Boolean(meData?.roles && Array.isArray(meData.roles)) &&
      meData!.roles!.some((role) => role && role.isActive !== false);

    if (!hasActiveAdminRole) {
      await fetch(`${API_URL}/api/v1/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: data.refreshToken }),
      }).catch(() => {});
      return NextResponse.json(
        { message: 'Access denied. Administrator role is required.' },
        { status: 403 },
      );
    }

    // Set the cookies securely
    await setAuthCookies(data.accessToken, data.refreshToken);

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ message }, { status: 500 });
  }
}
