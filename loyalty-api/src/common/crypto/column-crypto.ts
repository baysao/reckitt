import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

/**
 * Column encryption for phone numbers and voucher codes (spec S9-17 and
 * the migration notes). Values are normalised to E.164, encrypted with
 * AES-256-GCM under a 32-byte master key, and stored as a self-describing
 * envelope that carries the key version. The blind index is HMAC-SHA256
 * under a SEPARATE key, so matching and rate limits never touch the
 * ciphertext key. The cloud key service waits on Open Question 8; local
 * development reads the keys from the environment.
 */

/** Envelope layout: [format=1][keyVersion u16BE][nonce 12B][ciphertext + GCM tag 16B]. */
const ENVELOPE_FORMAT = 1;
const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = 3;

export class InvalidPhoneError extends Error {
  constructor(raw: string) {
    super(`not a valid phone number: ${JSON.stringify(raw)}`);
    this.name = 'InvalidPhoneError';
  }
}

export class ColumnCryptoKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ColumnCryptoKeyError';
  }
}

export class ColumnCipherError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ColumnCipherError';
  }
}

/**
 * E.164 normalisation, the one documented rule for every phone that enters
 * the system (maps to the PHONE_INVALID api error when it throws):
 * 1. strip spaces, dots, dashes and parentheses;
 * 2. a leading 00 becomes a leading +;
 * 3. a leading 0 becomes +84 (Vietnam trunk prefix);
 * 4. a bare number becomes +84 plus the digits (Vietnamese subscriber
 *    number without trunk);
 * 5. a leading + is kept as is;
 * 6. the result must be + followed by 8 to 15 digits starting 1 to 9,
 *    otherwise InvalidPhoneError.
 * A country code typed without a leading + or 0 is not recognised.
 */
export function normalisePhone(raw: string): string {
  const digits = raw.replace(/[ .()\-]/g, '');
  let e164: string;
  if (digits.startsWith('+')) {
    e164 = digits;
  } else if (digits.startsWith('00')) {
    e164 = `+${digits.slice(2)}`;
  } else if (digits.startsWith('0')) {
    e164 = `+84${digits.slice(1)}`;
  } else {
    e164 = `+84${digits}`;
  }
  if (!/^\+[1-9]\d{7,14}$/.test(e164)) {
    throw new InvalidPhoneError(raw);
  }
  return e164;
}

export interface ColumnCryptoKeys {
  /** Version stamped into every envelope and blind index made now. */
  readonly keyVersion: number;
  /** AES-256-GCM data key for keyVersion; 32 bytes. */
  readonly masterKey: Buffer;
  /** Separate HMAC-SHA256 blind index key; 32 bytes. */
  readonly hmacKey: Buffer;
}

function parseHexKey(env: Record<string, string | undefined>, name: string): Buffer {
  const value = env[name];
  if (!value) {
    throw new ColumnCryptoKeyError(`${name} is missing: expected 64 hex characters (32 bytes)`);
  }
  if (!/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new ColumnCryptoKeyError(`${name} must be exactly 64 hex characters (32 bytes)`);
  }
  return Buffer.from(value, 'hex');
}

/** Reads MASTER_KEY, BLIND_INDEX_KEY and MASTER_KEY_VERSION from the environment. */
export function loadColumnCryptoKeys(env: Record<string, string | undefined>): ColumnCryptoKeys {
  const masterKey = parseHexKey(env, 'MASTER_KEY');
  const hmacKey = parseHexKey(env, 'BLIND_INDEX_KEY');
  let keyVersion = 1;
  const raw = env.MASTER_KEY_VERSION;
  if (raw !== undefined && raw !== '') {
    keyVersion = Number.parseInt(raw, 10);
  }
  if (!Number.isInteger(keyVersion) || keyVersion < 1 || keyVersion > 65535) {
    throw new ColumnCryptoKeyError('MASTER_KEY_VERSION must be an integer between 1 and 65535');
  }
  return { keyVersion, masterKey, hmacKey };
}

function assertMasterKey(masterKey: Buffer): void {
  if (masterKey.length !== KEY_BYTES) {
    throw new ColumnCryptoKeyError(`the master key must be ${KEY_BYTES} bytes, got ${masterKey.length}`);
  }
}

function assertKeyVersion(keyVersion: number): void {
  if (!Number.isInteger(keyVersion) || keyVersion < 1 || keyVersion > 65535) {
    throw new ColumnCryptoKeyError(`keyVersion must be an integer between 1 and 65535, got ${keyVersion}`);
  }
}

/**
 * Encrypts plaintext under the master key and stamps keyVersion into the
 * envelope. Used for phone numbers (after normalisePhone) and voucher
 * codes alike; voucher codes add no blind index because they are looked
 * up by their own stored value.
 */
export function encryptColumn(plaintext: string, masterKey: Buffer, keyVersion: number): Buffer {
  assertMasterKey(masterKey);
  assertKeyVersion(keyVersion);
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', masterKey, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const envelope = Buffer.alloc(HEADER_BYTES + NONCE_BYTES + ciphertext.length + TAG_BYTES);
  envelope[0] = ENVELOPE_FORMAT;
  envelope.writeUInt16BE(keyVersion, 1);
  nonce.copy(envelope, HEADER_BYTES);
  ciphertext.copy(envelope, HEADER_BYTES + NONCE_BYTES);
  cipher.getAuthTag().copy(envelope, HEADER_BYTES + NONCE_BYTES + ciphertext.length);
  return envelope;
}

/**
 * Resolves the key for the envelope's keyVersion, decrypts and
 * authenticates. Rotation re-encrypts rows in a background job; during a
 * rotation the resolver answers with both the old and the new key.
 */
export function decryptColumn(envelope: Buffer, keyFor: (keyVersion: number) => Buffer | undefined): { plaintext: string; keyVersion: number } {
  if (envelope.length < HEADER_BYTES + NONCE_BYTES + TAG_BYTES) {
    throw new ColumnCipherError('ciphertext envelope is truncated');
  }
  if (envelope[0] !== ENVELOPE_FORMAT) {
    throw new ColumnCipherError(`unknown ciphertext envelope format ${envelope[0]}`);
  }
  const keyVersion = envelope.readUInt16BE(1);
  const key = keyFor(keyVersion);
  if (!key) {
    throw new ColumnCryptoKeyError(`no key available for keyVersion ${keyVersion}`);
  }
  assertMasterKey(key);
  const nonce = envelope.subarray(HEADER_BYTES, HEADER_BYTES + NONCE_BYTES);
  const body = envelope.subarray(HEADER_BYTES + NONCE_BYTES);
  const ciphertext = body.subarray(0, body.length - TAG_BYTES);
  const tag = body.subarray(body.length - TAG_BYTES);
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, nonce);
    decipher.setAuthTag(tag);
    return { plaintext: Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8'), keyVersion };
  } catch {
    throw new ColumnCipherError('ciphertext failed authentication: it was tampered with or encrypted under another key');
  }
}

/**
 * Blind index over a normalised value: HMAC-SHA256 under the separate
 * index key. The keyVersion is bound into the message so indexes made
 * under different key versions never collide even if the same key bytes
 * were reused across versions. Stable for identical inputs, which is what
 * matching and rate limits rely on.
 */
export function hmacBlindIndex(value: string, hmacKey: Buffer, keyVersion: number): Buffer {
  if (hmacKey.length !== KEY_BYTES) {
    throw new ColumnCryptoKeyError(`the blind index key must be ${KEY_BYTES} bytes, got ${hmacKey.length}`);
  }
  assertKeyVersion(keyVersion);
  const versionTag = Buffer.alloc(4);
  versionTag.writeUInt32BE(keyVersion, 0);
  return createHmac('sha256', hmacKey).update(versionTag).update(value, 'utf8').digest();
}
