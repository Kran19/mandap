import { NextResponse } from 'next/server';
import { API_URL, NO_STORE_HEADERS } from '@/lib/api/config';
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
    const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const email = typeof raw?.email === 'string' ? raw.email.trim() : '';
    const phone = typeof raw?.phone === 'string' ? raw.phone.trim() : '';
    const reason = typeof raw?.reason === 'string' ? raw.reason.trim() : '';

    if (!email && !phone) {
      return NextResponse.json(
        { message: 'Please provide your registered email or phone number.' },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (email.length > 254 || phone.length > 32 || reason.length > 1000) {
      return NextResponse.json(
        { message: 'Input exceeds maximum allowed length.' },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const identifier = email && phone ? `${email} / ${phone}` : email || phone;
    const clientHeaders = extractClientForwardHeaders(request.headers);
    const res = await fetch(`${API_URL}/api/v1/auth/delete-account-request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...clientHeaders,
      },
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
        {
          status: res.status >= 400 && res.status < 500 ? res.status : 502,
          headers: NO_STORE_HEADERS,
        },
      );
    }

    return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { message: 'Unable to submit deletion request right now.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
