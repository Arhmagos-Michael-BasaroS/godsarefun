/**
 * Pure TypeScript Base58 codec and Solana mint address validator (zero external deps).
 */

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_MAP = new Map<string, number>();
for (let i = 0; i < BASE58_ALPHABET.length; i++) {
  BASE58_MAP.set(BASE58_ALPHABET[i], i);
}

const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Decodes a Base58 string into raw bytes, returning null on invalid characters.
 */
export function decodeBase58(input: string): Uint8Array | null {
  if (input.length === 0) return null;

  const bytes: number[] = [0];
  for (let i = 0; i < input.length; i++) {
    const value = BASE58_MAP.get(input[i]);
    if (value === undefined) return null;

    let carry = value;
    for (let j = 0; j < bytes.length; j++) {
      const current = bytes[j] * 58 + carry;
      bytes[j] = current & 0xff;
      carry = current >> 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }

  let leadingZeros = 0;
  while (leadingZeros < input.length && input[leadingZeros] === '1') {
    leadingZeros++;
  }

  // All-'1' strings produce bytes=[0]; trim the synthetic zero so only leadingZeros remain.
  const trimmedLength = bytes.length === 1 && bytes[0] === 0 ? 0 : bytes.length;
  const output = new Uint8Array(leadingZeros + trimmedLength);
  for (let i = 0; i < trimmedLength; i++) {
    output[leadingZeros + i] = bytes[trimmedLength - 1 - i];
  }
  return output;
}

/**
 * Encodes raw bytes into a canonical Base58 string.
 */
export function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';

  let leadingZeros = 0;
  while (leadingZeros < bytes.length && bytes[leadingZeros] === 0) {
    leadingZeros++;
  }

  const digits: number[] = [];
  for (let i = leadingZeros; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      const current = (digits[j] << 8) + carry;
      digits[j] = current % 58;
      carry = (current / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }

  let out = '1'.repeat(leadingZeros);
  for (let i = digits.length - 1; i >= 0; i--) {
    out += BASE58_ALPHABET[digits[i]];
  }
  return out;
}

/**
 * Validates that an address is canonical Base58 representing an exact 32-byte Solana public key.
 */
export function isValidSolanaMint(address: string): boolean {
  if (!BASE58_REGEX.test(address)) return false;
  const decoded = decodeBase58(address);
  return decoded !== null && decoded.length === 32;
}

/**
 * Formats a Solana public key for readable plain-English card details.
 */
export function shortenAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}
