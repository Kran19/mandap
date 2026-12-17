export const API_URL = process.env.API_URL || 'http://localhost:3000';

export const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, private' } as const;

export function hasActiveAdminRole(
  roles: Array<{ isActive?: boolean }> | null | undefined,
): boolean {
  return Boolean(Array.isArray(roles) && roles.some((r) => r && r.isActive === true));
}

