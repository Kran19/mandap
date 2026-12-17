const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

export function assertSafeId(id: string, label: string = 'ID'): string {
  if (typeof id !== 'string' || !SAFE_ID_REGEX.test(id)) {
    throw new Error(`Invalid ${label} format.`);
  }
  return encodeURIComponent(id);
}
