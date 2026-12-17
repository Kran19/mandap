import { describe, it, expect } from 'vitest';
import { assertSafeId } from './id';

describe('assertSafeId', () => {
  it('accepts valid UUIDs and alphanumeric/dash/underscore IDs', () => {
    expect(assertSafeId('550e8400-e29b-41d4-a716-446655440000')).toBe(
      '550e8400-e29b-41d4-a716-446655440000',
    );
    expect(assertSafeId('plan_pro_1')).toBe('plan_pro_1');
  });

  it('rejects path traversal, query injection, and empty strings', () => {
    expect(() => assertSafeId('../users')).toThrow();
    expect(() => assertSafeId('123?admin=true')).toThrow();
    expect(() => assertSafeId('123/refund')).toThrow();
    expect(() => assertSafeId('')).toThrow();
  });
});
