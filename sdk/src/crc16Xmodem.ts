/** CRC16-XModem — the checksum used in Stellar strkey envelopes (SEP-23).

Used by the muxed contract address decoder to verify the strkey payload
before trusting its contract hash and 64-bit id.

References
• SEP-23: https://github.com/stellar/sep-23
• STRKEY-ENVIRONMENT checksum (CRC16-XMODEM): stellar-ledger stellar-base strkey
*/

/** Compute the CRC16-XModem of `bytes`.

@param bytes the bytes to checksum.
@returns the 16-bit CRC, as an unsigned integer in [0, 65535].
*/
export function crc16Xmodem(bytes: Uint8Array): number {
  let crc = 0x0000;
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc =
        (crc & 0x8000) !== 0
          ? ((crc << 1) ^ 0x1021) & 0xffff
          : (crc << 1) & 0xffff;
    }
  }
  return crc;
}
