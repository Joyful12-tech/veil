/** @pkg invisible-wallet-sdk — CAP-84 muxed contract address (protocol 30, strkey `W…`).

A `W…` address pairs a contract id with an unsigned 64-bit id, so one contract
can hold a balance per customer. Its strkey payload is the 32-byte contract hash
followed by the 8-byte big-endian id, prefixed with version byte `0xB0` and
suffixed with a CRC16-XModem checksum — the same envelope as every other Stellar
strkey, pinned by the test vectors in SEP-23.

`StrKey.isValidMuxedContract` only exists from `@stellar/stellar-sdk` 17.3
(protocol 30); this package builds on 15.x, so the envelope is decoded here. It
is a real checksum check, not a look at the first letter: a mistyped `W…` is
rejected. The same decoder lives in the mobile app
(`frontend/mobile/lib/address.ts`); both are tested against the SEP-23 vectors,
so they cannot drift apart.

References
• CAP-84 / protocol 30: https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md
• SEP-23 muxed account / contract test vectors: https://github.com/stellar/sep-23
*/

import { StrKey } from '@stellar/stellar-sdk';
import { crc16Xmodem } from './crc16Xmodem';
import { decodeBase32 } from './base32';

// ── Constants ────────────────────────────────────────────────────────────────────

/** Version byte for the muxed contract strkey envelope (CAP-84). */
const MUXED_CONTRACT_VERSION = 0xb0;

/** A `W…` address is always 69 base32 characters. */
export const MUXED_CONTRACT_ADDRESS_LENGTH = 69;

/** Bytes in the contract-hash portion of the payload. */
const CONTRACT_HASH_LENGTH = 32;

/** Bytes in the 64-bit id portion of the payload. */
const MUXED_ID_LENGTH = 8;

/** Bytes reserved at the end of the payload for the CRC16-XModem checksum. */
const CHECKSUM_LENGTH = 2;

/**
 * Why a valid `W…` address cannot be paid from this package yet.
 *
 * A muxed contract is credited by a Stellar Asset Contract `transfer`, a Soroban
 * operation carrying an `SC_ADDRESS_TYPE_MUXED_CONTRACT` argument. This package
 * builds on Stellar SDK 15, whose XDR predates the protocol-30 type, so that
 * transaction cannot be encoded at all. The wallet says so instead of calling a
 * valid address invalid — or dropping the id and paying the bare contract, which
 * would credit the wrong balance.
 */
export const MUXED_CONTRACT_UNSUPPORTED_MESSAGE =
  'W… is a muxed contract address. It is a valid Stellar address, but it is credited by a Stellar Asset Contract transfer, which this version of the wallet cannot build yet.';

// ── Types ────────────────────────────────────────────────────────────────────────

/** The parts of a validated `W…` address: base contract hash and 64-bit id. */
export type MuxedContractAddress = {
  /** The 32-byte contract hash (the `C…` base address the muxed contract is built on). */
  contractHash: Uint8Array;
  /** The unsigned 64-bit id carried by this muxed contract address. */
  id: bigint;
};

// ── Validation ───────────────────────────────────────────────────────────────────

/** True for a well-formed CAP-84 muxed contract address (`W…`).

A `W…` is a valid Stellar *canonical* address: it is a real Soroban
`ScAddress` whose XDR form is `ScAddressTypeMuxedContract`. It is **not** a
classic payment destination — a classic `payment` operation cannot send to it;
only a Stellar Asset Contract `transfer` carrying an
`SC_ADDRESS_TYPE_MUXED_CONTRACT` argument can credit it.

Call this from `isValidDestination`/`isValidStellarAddress` so a `W…` is neither
rejected as "not a Stellar address" nor silently paid as a bare `C…` (which
would lose the id and credit the wrong balance).

@param value a trimmed candidate `W…` address (base32, 69 chars).
@returns true when the strkey envelope (version, hash, id, CRC) is well formed
         and matches the SEP-23 test vectors.
*/
export function isValidMuxedContractAddress(value: string): boolean {
  return decodeMuxedContractAddress(value) != null;
}

// ── Decode ───────────────────────────────────────────────────────────────────────

/** Decode a `W…` address, or `null` when it is not one.

The check is a strkey envelope check, not a length/first-letter heuristic:
a `W…` that is the wrong length, has a bad version byte, a bad base32 alphabet,
or a failing CRC16-XModem checksum returns `null`. So callers get a real
"not a muxed contract address", not a silent acceptance of a mistyped value.

@param value a trimmed candidate `W…` address.
@returns the contract hash and 64-bit id, or `null` when the value is not a
        well-formed muxed contract strkey.
*/
export function decodeMuxedContractAddress(
  value: string,
): MuxedContractAddress | null {
  if (value.length !== MUXED_CONTRACT_ADDRESS_LENGTH) return null;

  const raw = decodeBase32(value);
  if (!raw) return null;
  if (raw.length !== 1 + CONTRACT_HASH_LENGTH + MUXED_ID_LENGTH + CHECKSUM_LENGTH)
    return null;
  if (raw[0] !== MUXED_CONTRACT_VERSION) return null;

  const body = raw.subarray(0, raw.length - CHECKSUM_LENGTH);
  const checksum =
    (raw[raw.length - 2] | (raw[raw.length - 1] << 8)) >>> 0;
  if (crc16Xmodem(body) !== checksum) return null;

  const payload = body.subarray(1);
  let id = 0n;
  for (let i = 0; i < MUXED_ID_LENGTH; i++) {
    id = (id << 8n) | BigInt(payload[CONTRACT_HASH_LENGTH + i]);
  }

  return {
    contractHash: payload.subarray(0, CONTRACT_HASH_LENGTH),
    id,
  };
}
