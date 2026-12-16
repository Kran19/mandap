export const DEFAULT_PAGE_LIMIT = 20;
export const PAGE_LIMIT_OPTIONS = [10, 20, 50, 100] as const;

export function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  { min = 1, max = 10000 }: { min?: number; max?: number } = {},
): number {
  const parsed = Number.parseInt(raw || '', 10);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function buildUpdatedQueryString(
  currentSearchParams: { toString(): string },
  updates: Record<string, string | null | undefined>,
  resetPageOnKeys: string[] = ['search', 'status', 'channel', 'trialFilter', 'metric', 'limit'],
): string {
  const params = new URLSearchParams(currentSearchParams.toString());
  let shouldResetPage = false;

  for (const [key, value] of Object.entries(updates)) {
    if (value && value !== 'ALL') {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    if (resetPageOnKeys.includes(key)) {
      shouldResetPage = true;
    }
  }

  if (shouldResetPage && !('page' in updates)) {
    params.delete('page');
  }

  return params.toString();
}

export type PaginationItem = number | 'ellipsis';

export function buildPaginationItems(currentPage: number, totalPages: number): PaginationItem[] {
  const safeTotal = Math.max(1, totalPages);
  const safeCurrent = Math.min(Math.max(1, currentPage), safeTotal);

  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, i) => i + 1);
  }

  const items: PaginationItem[] = [1];
  const left = Math.max(2, safeCurrent - 1);
  const right = Math.min(safeTotal - 1, safeCurrent + 1);

  if (left > 2) {
    items.push('ellipsis');
  }

  for (let p = left; p <= right; p += 1) {
    items.push(p);
  }

  if (right < safeTotal - 1) {
    items.push('ellipsis');
  }

  items.push(safeTotal);
  return items;
}
