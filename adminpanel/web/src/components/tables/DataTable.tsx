'use client';

import React from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Pagination } from '@/types';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { buildPaginationItems, PAGE_LIMIT_OPTIONS } from '@/lib/pagination';

export interface DataTableColumn<T> {
  header: React.ReactNode;
  accessorKey?: keyof T;
  cell?: (item: T) => React.ReactNode;
  headerClassName?: string;
  cellClassName?: string;
}

interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  pagination?: Pagination;
  onPageChange?: (page: number) => void;
  onLimitChange?: (limit: number) => void;
  pageSizeOptions?: readonly number[];
  isLoading?: boolean;
  emptyMessage?: string;
  rowKey: (item: T) => string;
}

export function DataTable<T>({
  data,
  columns,
  pagination,
  onPageChange,
  onLimitChange,
  pageSizeOptions = PAGE_LIMIT_OPTIONS,
  isLoading,
  emptyMessage = 'No results found.',
  rowKey,
}: DataTableProps<T>) {
  const total = pagination?.total ?? 0;
  const limit = Math.max(1, pagination?.limit ?? 20);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.min(Math.max(1, pagination?.page ?? 1), totalPages);
  const startRow = total === 0 ? 0 : (currentPage - 1) * limit + 1;
  const endRow = total === 0 ? 0 : Math.min(currentPage * limit, total);
  const pageItems = pagination ? buildPaginationItems(currentPage, totalPages) : [];

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <Table>
          <TableHeader className="bg-gray-50/80">
            <TableRow className="hover:bg-gray-50/80">
              {columns.map((col, i) => (
                <TableHead
                  key={i}
                  className={cn(
                    'whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-600',
                    col.headerClassName,
                  )}
                >
                  {col.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-sm text-gray-500">
                  Loading...
                </TableCell>
              </TableRow>
            ) : data.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-sm text-gray-500">
                  {emptyMessage}
                </TableCell>
              </TableRow>
            ) : (
              data.map((row) => (
                <TableRow key={rowKey(row)} className="hover:bg-gray-50/70">
                  {columns.map((col, i) => (
                    <TableCell
                      key={i}
                      className={cn('px-4 py-3.5 text-sm text-gray-700 align-middle', col.cellClassName)}
                    >
                      {col.cell ? col.cell(row) : col.accessorKey ? String(row[col.accessorKey] ?? '-') : null}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {pagination && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
          <div className="text-sm text-gray-600">
            {total === 0 ? (
              <span>Showing 0 results</span>
            ) : (
              <>
                Showing <span className="font-semibold text-gray-900">{startRow}</span> to{' '}
                <span className="font-semibold text-gray-900">{endRow}</span> of{' '}
                <span className="font-semibold text-gray-900">{total}</span> results
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {onLimitChange && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-600">
                <span>Rows:</span>
                <select
                  aria-label="Rows per page"
                  value={limit}
                  onChange={(e) => onLimitChange(Number(e.target.value))}
                  className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-800 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  {pageSizeOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <nav aria-label="Pagination" className="inline-flex items-center gap-1">
              <button
                type="button"
                aria-label="First page"
                title="First page"
                onClick={() => onPageChange?.(1)}
                disabled={!onPageChange || currentPage <= 1}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Previous page"
                title="Previous page"
                onClick={() => onPageChange?.(currentPage - 1)}
                disabled={!onPageChange || currentPage <= 1}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              {pageItems.map((item, idx) =>
                item === 'ellipsis' ? (
                  <span key={`ellipsis-${idx}`} className="px-1.5 text-xs font-medium text-gray-400">
                    ...
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    aria-label={`Page ${item}`}
                    aria-current={item === currentPage ? 'page' : undefined}
                    onClick={() => onPageChange?.(item)}
                    disabled={!onPageChange || item === currentPage}
                    className={cn(
                      'inline-flex h-8 min-w-[2rem] items-center justify-center rounded-lg border px-2 text-xs font-semibold transition-colors',
                      item === currentPage
                        ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                        : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed',
                    )}
                  >
                    {item}
                  </button>
                ),
              )}

              <button
                type="button"
                aria-label="Next page"
                title="Next page"
                onClick={() => onPageChange?.(currentPage + 1)}
                disabled={!onPageChange || currentPage >= totalPages}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Last page"
                title="Last page"
                onClick={() => onPageChange?.(totalPages)}
                disabled={!onPageChange || currentPage >= totalPages}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ChevronsRight className="h-4 w-4" />
              </button>
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}
