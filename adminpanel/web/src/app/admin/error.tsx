'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Admin view error:', error);
  }, [error]);

  return (
    <div className="rounded-xl border border-red-200 bg-white p-8 max-w-lg mx-auto my-12 text-center space-y-4 shadow-sm">
      <h2 className="text-lg font-semibold text-gray-900">Unable to load admin view</h2>
      <p className="text-sm text-gray-600">
        {error.message || 'An unexpected error occurred while loading this section.'}
      </p>
      <div className="flex items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
        >
          Retry
        </button>
        <Link
          href="/admin"
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
        >
          Dashboard
        </Link>
      </div>
    </div>
  );
}
