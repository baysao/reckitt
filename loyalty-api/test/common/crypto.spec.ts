import { describe, expect, it } from 'vitest';
import {
  ColumnCipherError,
  ColumnCryptoKeyError,
  decryptColumn,
  encryptColumn,
  hmacBlindIndex,
  InvalidPhoneError,
  loadColumnCryptoKeys,
  normalisePhone,
} from '../../src/common/crypto/column-crypto';

const MASTER_KEY = Buffer.alloc(32, 0x2a);
const OTHER_MASTER_KEY = Buffer.alloc(32, 0x2b);
const HMAC_KEY = Buffer.alloc(32, 0x11);
const PHONE = '+84912345678';

describe('normalisePhone', () => {
  it('normalises the documented Vietnamese formats to E.164', () => {
    expect(normalisePhone('+84 912 345 678')).toBe('+84912345678');
    expect(normalisePhone('0912345678')).toBe('+84912345678');
    expect(normalisePhone('091 234 5678')).toBe('+84912345678');
    expect(normalisePhone('912345678')).toBe('+84912345678');
    expect(normalisePhone('0084912345678')).toBe('+84912345678');
    expect(normalisePhone('+84-912-345-678')).toBe('+84912345678');
    expect(normalisePhone('+12025550123')).toBe('+12025550123');
  });

  it('refuses numbers that cannot be E.164', () => {
    expect(() => normalisePhone('12345')).toThrow(InvalidPhoneError);
    expect(() => normalisePhone('abc')).toThrow(InvalidPhoneError);
    expect(() => normalisePhone('')).toThrow(InvalidPhoneError);
    expect(() => normalisePhone('+8412345')).toThrow(InvalidPhoneError);
  });
});

describe('encryptColumn and decryptColumn', () => {
  it('round trips to the exact plaintext and reports the key version', () => {
    const envelope = encryptColumn(PHONE, MASTER_KEY, 3);

    expect(Buffer.isBuffer(envelope)).toBe(true);
    expect(decryptColumn(envelope, () => MASTER_KEY)).toEqual({
      plaintext: PHONE,
      keyVersion: 3,
    });
  });

  it('round trips voucher codes with the same functions', () => {
    const code = 'VCHR-9F2K-7Q1M';
    const envelope = encryptColumn(code, MASTER_KEY, 1);
    expect(decryptColumn(envelope, () => MASTER_KEY)).toEqual({ plaintext: code, keyVersion: 1 });
  });

  it('produces a different envelope for the same value on each encryption', () => {
    const first = encryptColumn(PHONE, MASTER_KEY, 1);
    const second = encryptColumn(PHONE, MASTER_KEY, 1);
    expect(first.equals(second)).toBe(false);
    expect(decryptColumn(first, () => MASTER_KEY).plaintext).toBe(PHONE);
    expect(decryptColumn(second, () => MASTER_KEY).plaintext).toBe(PHONE);
  });

  it('rejects a wrong key with an authentication failure', () => {
    const envelope = encryptColumn(PHONE, MASTER_KEY, 1);
    expect(() => decryptColumn(envelope, () => OTHER_MASTER_KEY)).toThrow(ColumnCipherError);
  });

  it('detects a tampered ciphertext byte', () => {
    const envelope = encryptColumn(PHONE, MASTER_KEY, 1);
    const tampered = Buffer.from(envelope);
    tampered[tampered.length - 20] ^= 0x01;
    expect(() => decryptColumn(tampered, () => MASTER_KEY)).toThrow(ColumnCipherError);
  });

  it('refuses an unknown envelope format and a truncated envelope', () => {
    const envelope = encryptColumn(PHONE, MASTER_KEY, 1);
    const wrongFormat = Buffer.from(envelope);
    wrongFormat[0] = 2;
    expect(() => decryptColumn(wrongFormat, () => MASTER_KEY)).toThrow(/envelope format/);
    expect(() => decryptColumn(envelope.subarray(0, 10), () => MASTER_KEY)).toThrow(/truncated/);
  });

  it('refuses a version the resolver cannot answer', () => {
    const envelope = encryptColumn(PHONE, MASTER_KEY, 7);
    expect(() => decryptColumn(envelope, () => undefined)).toThrow(ColumnCryptoKeyError);
    expect(() => decryptColumn(envelope, (version) => (version === 1 ? MASTER_KEY : undefined))).toThrow(
      /keyVersion 7/,
    );
  });

  it('decrypts an envelope made under an older key version during rotation', () => {
    const oldKey = Buffer.alloc(32, 0x2a);
    const newKey = Buffer.alloc(32, 0x2c);
    const envelope = encryptColumn(PHONE, oldKey, 4);
    const resolved = decryptColumn(envelope, (version) => (version === 4 ? oldKey : version === 5 ? newKey : undefined));
    expect(resolved).toEqual({ plaintext: PHONE, keyVersion: 4 });
  });

  it('refuses a master key that is not 32 bytes and an out of range key version', () => {
    expect(() => encryptColumn(PHONE, Buffer.alloc(31), 1)).toThrow(ColumnCryptoKeyError);
    expect(() => encryptColumn(PHONE, MASTER_KEY, 0)).toThrow(ColumnCryptoKeyError);
    expect(() => encryptColumn(PHONE, MASTER_KEY, 70000)).toThrow(ColumnCryptoKeyError);
  });
});

describe('hmacBlindIndex', () => {
  it('is stable for identical inputs and pinned to the documented scheme', () => {
    const index = hmacBlindIndex(PHONE, HMAC_KEY, 1);
    expect(index.equals(hmacBlindIndex(PHONE, HMAC_KEY, 1))).toBe(true);
    expect(index.toString('hex')).toBe(
      '62dc0fa7bdc826a2e2ef9b960adf6b277c941f9432a312e028adf3e56d47ef35',
    );
    expect(index.length).toBe(32);
  });

  it('separates values, keys and key versions', () => {
    const base = hmacBlindIndex(PHONE, HMAC_KEY, 1);
    expect(base.equals(hmacBlindIndex('+84912345679', HMAC_KEY, 1))).toBe(false);
    expect(base.equals(hmacBlindIndex(PHONE, Buffer.alloc(32, 0x12), 1))).toBe(false);
    expect(base.equals(hmacBlindIndex(PHONE, HMAC_KEY, 2))).toBe(false);
  });

  it('refuses an index key that is not 32 bytes', () => {
    expect(() => hmacBlindIndex(PHONE, Buffer.alloc(16), 1)).toThrow(ColumnCryptoKeyError);
  });
});

describe('loadColumnCryptoKeys', () => {
  const VALID_ENV = {
    MASTER_KEY: 'aa'.repeat(32),
    BLIND_INDEX_KEY: 'bb'.repeat(32),
    MASTER_KEY_VERSION: '3',
  };

  it('parses the hex keys and the version', () => {
    const keys = loadColumnCryptoKeys(VALID_ENV);
    expect(keys.keyVersion).toBe(3);
    expect(keys.masterKey).toEqual(Buffer.from('aa'.repeat(32), 'hex'));
    expect(keys.hmacKey).toEqual(Buffer.from('bb'.repeat(32), 'hex'));
    expect(keys.masterKey.length).toBe(32);
  });

  it('defaults the version to 1 when unset', () => {
    const keys = loadColumnCryptoKeys({
      MASTER_KEY: 'aa'.repeat(32),
      BLIND_INDEX_KEY: 'bb'.repeat(32),
    });
    expect(keys.keyVersion).toBe(1);
  });

  it('refuses missing, malformed and out of range values', () => {
    expect(() => loadColumnCryptoKeys({})).toThrow(/MASTER_KEY is missing/);
    expect(() => loadColumnCryptoKeys({ MASTER_KEY: 'zz', BLIND_INDEX_KEY: 'bb'.repeat(32) })).toThrow(
      /64 hex characters/,
    );
    expect(() => loadColumnCryptoKeys({ MASTER_KEY: 'aa'.repeat(31), BLIND_INDEX_KEY: 'bb'.repeat(32) })).toThrow(
      /64 hex characters/,
    );
    expect(() => loadColumnCryptoKeys({ MASTER_KEY: 'aa'.repeat(32) })).toThrow(/BLIND_INDEX_KEY is missing/);
    expect(() => loadColumnCryptoKeys({
      MASTER_KEY: 'aa'.repeat(32),
      BLIND_INDEX_KEY: 'bb'.repeat(32),
      MASTER_KEY_VERSION: '70000',
    })).toThrow(/between 1 and 65535/);
    expect(() => loadColumnCryptoKeys({
      MASTER_KEY: 'aa'.repeat(32),
      BLIND_INDEX_KEY: 'bb'.repeat(32),
      MASTER_KEY_VERSION: 'zero',
    })).toThrow(/between 1 and 65535/);
  });
});
