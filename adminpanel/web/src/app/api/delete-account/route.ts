import { NextResponse } from 'next/server';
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
    const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const email = typeof raw?.email === 'string' ? raw.email.trim() : '';
    const phone = typeof raw?.phone === 'string' ? raw.phone.trim() : '';
    const reason = typeof raw?.reason === 'string' ? raw.reason.trim() : '';

    if (!email && !phone) {
      return NextResponse.json(
        { message: 'Please provide your registered email or phone number.' },
        { status: 400 },
      );
    }

    if (email.length > 254 || phone.length > 32 || reason.length > 1000) {
      return NextResponse.json(
        { message: 'Input exceeds maximum allowed length.' },
        { status: 400 },
      );
    }

    const identifier = email && phone ? `${email} / ${phone}` : email || phone;
    const res = await fetch(`${API_URL}/api/v1/auth/delete-account-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier,
        ...(reason ? { reason } : {}),
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { message: 'Failed to record deletion request. Please try again later.' },
        { status: res.status >= 400 && res.status < 500 ? res.status : 502 },
      );
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { message: 'Unable to submit deletion request right now.' },
      { status: 500 },
    );
  }
}
