/** Base32 (RFC 4648, `A–Z2–7`, no padding) helpers for Stellar strkeys.

Stellar strkeys are encoded in uppercase base32 without padding. This decoder is
used by the muxed contract address (`W…`) envelope check.

References
• RFC 4648 §6: https://www.rfc-editor.org/rfc/rfc4648#section-6
• SEP-23 strkey encoding: https://github.com/stellar/sep-23
*/

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Decode an uppercase, unpadded base32 string to bytes.

@param value an uppercase base32 string with no padding (Stellar strkey form).
@returns the decoded bytes, or `null` when the string contains a character
        outside the base32 alphabet or is otherwise malformed.
*/
export function decodeBase32(value: string): Uint8Array | null {
  const expectedBytes = Math.floor((value.length * 5) / 8);
  const out = new Uint8Array(expectedBytes);
  let written = 0;
  let buffer = 0;
  let bits = 0;

  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) return null;
    buffer = (buffer << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out[written++] = (buffer >>> (bits - 8)) & 0xff;
      bits -= 8;
      buffer &= (1 << bits) - 1;
    }
  }

  // Trailing partial bits (value.length*5 not a multiple of 8) are padding;
  // accept the string only when it decodes to an exact number of bytes.
  if (written !== expectedBytes) return null;
  return out;
}
