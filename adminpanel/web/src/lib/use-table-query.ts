'use client';

import { useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { buildUpdatedQueryString } from './pagination';

export function useTableQueryParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const updateParams = useCallback(
    (updates: Record<string, string | null | undefined>) => {
      const qs = buildUpdatedQueryString(searchParams, updates);
      router.push(qs ? `${pathname}?${qs}` : pathname);
    },
    [pathname, router, searchParams],
  );

  const handlePageChange = useCallback(
    (page: number) => {
      updateParams({ page: page <= 1 ? null : String(page) });
    },
    [updateParams],
  );

  const handleLimitChange = useCallback(
    (limit: number) => {
      updateParams({ limit: String(limit) });
    },
    [updateParams],
  );

  return {
    router,
    pathname,
    searchParams,
    updateParams,
    handlePageChange,
    handleLimitChange,
  };
}
