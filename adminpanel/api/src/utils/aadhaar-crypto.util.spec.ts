import { describe, it, expect } from 'vitest';
import { encryptAadhaar, decryptAadhaar, maskAadhaar } from './aadhaar-crypto.util.js';

describe('aadhaar-crypto.util', () => {
  it('encrypts and decrypts Aadhaar numbers round-trip with AES-256-GCM', () => {
    const encrypted = encryptAadhaar('1234 5678 9012');
    expect(encrypted).toBeTruthy();
    expect(encrypted!.startsWith('enc:v1:')).toBe(true);
    expect(encrypted).not.toContain('9012');
    expect(decryptAadhaar(encrypted)).toBe('1234 5678 9012');
    expect(maskAadhaar(encrypted)).toBe('XXXX-XXXX-9012');
  });

  it('is idempotent on already-encrypted values and supports legacy plaintext masking', () => {
    const once = encryptAadhaar('999988887777');
    const twice = encryptAadhaar(once);
    expect(twice).toBe(once);
    expect(maskAadhaar('999988887777')).toBe('XXXX-XXXX-7777');
    expect(maskAadhaar(null)).toBeNull();
  });
});
