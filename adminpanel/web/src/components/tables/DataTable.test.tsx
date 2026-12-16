import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DataTable } from './DataTable';
import { buildPaginationItems, buildUpdatedQueryString, parsePositiveInt } from '@/lib/pagination';

describe('pagination helpers', () => {
  it('parses bounded positive integers safely', () => {
    expect(parsePositiveInt(undefined, 20)).toBe(20);
    expect(parsePositiveInt('-5', 20)).toBe(1);
    expect(parsePositiveInt('500', 20, { min: 1, max: 100 })).toBe(100);
    expect(parsePositiveInt('abc', 20)).toBe(20);
  });

  it('builds compact page lists with ellipses when needed', () => {
    expect(buildPaginationItems(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(buildPaginationItems(5, 12)).toEqual([1, 'ellipsis', 4, 5, 6, 'ellipsis', 12]);
    expect(buildPaginationItems(1, 10)).toEqual([1, 2, 'ellipsis', 10]);
  });

  it('resets page when search, filter, or limit changes', () => {
    const qs = new URLSearchParams('page=3&search=93276');
    expect(buildUpdatedQueryString(qs, { limit: '50' })).toBe('search=93276&limit=50');
    expect(buildUpdatedQueryString(qs, { search: '' })).toBe('');
    expect(buildUpdatedQueryString(qs, { page: '4' })).toBe('page=4&search=93276');
  });
});

describe('DataTable pagination UI', () => {
  it('renders page numbers, rows-per-page selector, and triggers callbacks', () => {
    const onPageChange = vi.fn();
    const onLimitChange = vi.fn();

    render(
      <DataTable
        data={[{ id: '1', name: 'Row 1' }]}
        columns={[{ header: 'Name', accessorKey: 'name' }]}
        pagination={{ total: 95, page: 2, limit: 20 }}
        onPageChange={onPageChange}
        onLimitChange={onLimitChange}
        rowKey={(r) => r.id}
      />,
    );

    expect(screen.getByText((_, node) => node?.textContent === 'Showing 21 to 40 of 95 results')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Page 4' }));
    expect(onPageChange).toHaveBeenCalledWith(4);

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenCalledWith(3);

    fireEvent.click(screen.getByRole('button', { name: 'Last page' }));
    expect(onPageChange).toHaveBeenCalledWith(5);

    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '50' } });
    expect(onLimitChange).toHaveBeenCalledWith(50);
  });
});
