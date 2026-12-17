import * as crypto from 'crypto';

const ENC_PREFIX = 'enc:v1:';

function getAadhaarKey(): Buffer {
  const configured = process.env.AADHAAR_ENCRYPTION_KEY?.trim();
  if (!configured && process.env.NODE_ENV === 'production') {
    throw new Error('AADHAAR_ENCRYPTION_KEY is required in production.');
  }
  const secret =
    configured ||
    process.env.JWT_SECRET ||
    'dev-aadhaar-key-do-not-use-in-prod';
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptAadhaar(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith(ENC_PREFIX)) return trimmed;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAadhaarKey(), iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptAadhaar(stored: string | null | undefined): string | null {
  if (!stored) return null;
  if (!stored.startsWith(ENC_PREFIX)) return stored;

  const parts = stored.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) return null;

  try {
    const iv = Buffer.from(parts[0], 'hex');
    const authTag = Buffer.from(parts[1], 'hex');
    const ciphertext = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getAadhaarKey(), iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function maskAadhaar(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const plain = decryptAadhaar(stored);
  if (!plain) return 'XXXX';
  const digits = plain.replace(/[^0-9]/g, '');
  if (digits.length >= 4) {
    return `XXXX-XXXX-${digits.slice(-4)}`;
  }
  return 'XXXX';
}
