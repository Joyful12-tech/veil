import { StrKey } from '@stellar/stellar-sdk';

// Hostname with a TLD — mirrors the SDK's origin-domain check (sdk/src/sep7.ts).
const DOMAIN_RE = /^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;

// ── CAP-84 muxed contract addresses (`W…`) ───────────────────────────────────
//
// A `W…` address pairs a contract with an unsigned 64-bit id, so one contract can
// hold a balance per customer. Its strkey payload is the 32-byte contract hash
// followed by the 8-byte big-endian id, prefixed with version byte `0xB0` and
// suffixed with a CRC16-XModem checksum — the same envelope as every other
// Stellar strkey, pinned by the test vectors in SEP-23.
//
// `StrKey.isValidMuxedContract` only exists from `@stellar/stellar-sdk` 17.3
// (protocol 30) and this app builds on 15.x, so the envelope is decoded here.
// It is a real checksum check, not a look at the first letter: a mistyped `W…`
// is rejected rather than accepted. The same decoder lives in the SDK package
// (`sdk/src/muxedContractAddress.ts`); both are tested against the SEP-23
// vectors, so they cannot drift apart.

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const MUXED_CONTRACT_VERSION = 0xb0;
const CONTRACT_HASH_LENGTH = 32;
const MUXED_ID_LENGTH = 8;
const CHECKSUM_LENGTH = 2;

function crc16Xmodem(bytes: Uint8Array): number {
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

function decodeBase32(value: string): Uint8Array | null {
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

  if (written !== expectedBytes) return null;
  return out;
}

/** The parts of a validated `W…` address: base contract hash and 64-bit id. */
export type MuxedContractAddress = {
  contractHash: Uint8Array;
  id: bigint;
};

/** True for a well-formed CAP-84 muxed contract address (`W…`). */
export function isValidMuxedContractAddress(value: string): boolean {
  return decodeMuxedContractAddress(value) != null;
}

/** A `W…` address is always 69 base32 characters. */
export const MUXED_CONTRACT_ADDRESS_LENGTH = 69;

/** Decode a `W…` address, or `null` if it is not one (length, version, crc, base32). */
export function decodeMuxedContractAddress(value: string): MuxedContractAddress | null {
  if (value.length !== MUXED_CONTRACT_ADDRESS_LENGTH) return null;

  const raw = decodeBase32(value);
  if (!raw) return null;
  if (raw.length !== 1 + CONTRACT_HASH_LENGTH + MUXED_ID_LENGTH + CHECKSUM_LENGTH) return null;
  if (raw[0] !== MUXED_CONTRACT_VERSION) return null;

  const body = raw.subarray(0, raw.length - CHECKSUM_LENGTH);
  const checksum = raw[raw.length - 2] | (raw[raw.length - 1] << 8);
  if (crc16Xmodem(body) !== checksum) return null;

  const payload = body.subarray(1);
  let id = 0n;
  for (let i = 0; i < MUXED_ID_LENGTH; i++) {
    id = (id << 8n) | BigInt(payload[CONTRACT_HASH_LENGTH + i]);
  }

  return { contractHash: payload.subarray(0, CONTRACT_HASH_LENGTH), id };
}

// ── Destination kinds ────────────────────────────────────────────────────────

/**
 * What a pasted destination actually is.
 *
 * `muxed-contract` is CAP-84 (protocol 30): a `W…` address is a contract that
 * carries a 64-bit id, so one contract can hold a balance per customer. It is a
 * valid Soroban `ScAddress` and nothing else — a Stellar Asset Contract
 * `transfer` can credit it, a classic payment operation cannot.
 */
export type StellarDestinationKind =
  | 'account'
  | 'muxed-account'
  | 'contract'
  | 'muxed-contract';

/** Classify an on-chain address by strkey type (`null` when it is not one). */
export function stellarDestinationKind(value: string): StellarDestinationKind | null {
  if (StrKey.isValidEd25519PublicKey(value)) return 'account';
  if (StrKey.isValidMed25519PublicKey(value)) return 'muxed-account';
  if (StrKey.isValidContract(value)) return 'contract';
  if (decodeMuxedContractAddress(value)) return 'muxed-contract';
  return null;
}

/**
 * True for a valid on-chain Stellar destination — a G… account, an M… muxed
 * account, a C… contract, or a W… muxed contract. Same rule as the SDK's
 * `isValidDestination` (`sdk/src/sep7.ts`), using strkey checksum validation.
 */
export function isValidStellarAddress(value: string): boolean {
  return stellarDestinationKind(value) !== null;
}

/** True for a `W…` muxed contract address (CAP-84) — never a classic payment destination. */
export function isMuxedContractAddress(value: string): boolean {
  return stellarDestinationKind(value) === 'muxed-contract';
}

/** True where a classic `payment` operation can pay: a G… account or an M… address. */
export function isClassicPaymentDestination(value: string): boolean {
  const kind = stellarDestinationKind(value);
  return kind === 'account' || kind === 'muxed-account';
}

/**
 * Why a valid `W…` address cannot be paid from this app yet.
 *
 * A muxed contract is credited by a Stellar Asset Contract `transfer`, a Soroban
 * operation carrying an `SC_ADDRESS_TYPE_MUXED_CONTRACT` argument. This app
 * builds on Stellar SDK 15, whose XDR predates the protocol-30 type, so that
 * transaction cannot be encoded at all. The wallet says so instead of calling a
 * valid address invalid — or dropping the id and paying the bare contract, which
 * would credit the wrong balance.
 */
export const MUXED_CONTRACT_UNSUPPORTED_MESSAGE =
  'W… is a muxed contract address. It is a valid Stellar address, but it is credited by a Stellar Asset Contract transfer, which this version of the wallet cannot build yet.';

/**
 * True for a well-formed SEP-2 federated address `name*domain` — exactly one
 * `*`, a non-empty name, and a hostname-shaped domain (`frontend/wallet/lib/
 * federation.ts` splits on `*` and requires both halves). This is a format
 * check only; resolving it to an account needs the domain's federation server.
 */
export function isFederatedAddress(value: string): boolean {
  const parts = value.split('*');
  if (parts.length !== 2) return false;
  const [name, domain] = parts;
  if (!name || !domain) return false;
  return DOMAIN_RE.test(domain);
}

/** True for any recipient we accept: an on-chain address or a federated address. */
export function isValidDestination(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  return isValidStellarAddress(v) || isFederatedAddress(v);
}
