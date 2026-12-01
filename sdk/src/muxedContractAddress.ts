/**
 * CAP-84 muxed contract addresses (`W…`).
 *
 * A `W…` address pairs a contract with an unsigned 64-bit id, so one contract
 * can hold a balance per customer. Its strkey payload is the 32-byte contract
 * hash followed by the 8-byte big-endian id, prefixed with version byte `0xB0`
 * and suffixed with a CRC16-XModem checksum — the same envelope as every other
 * Stellar strkey, and what the test vectors in SEP-23 pin down.
 *
 * Why this is implemented here rather than called from the SDK: `StrKey` only
 * learned `isValidMuxedContract` in `@stellar/stellar-sdk` 17.3.0 (protocol 30),
 * and this repo is on 15.x. Decoding the strkey is the whole of what a validator
 * needs, it has no XDR dependency, and keeping it here means the address check
 * does not force a chain-wide SDK bump. Operations that actually *pay* a `W…`
 * address (a Soroban `SC_ADDRESS_TYPE_MUXED_CONTRACT`, added in the same
 * protocol) do need that upgrade.
 *
 * Reference: https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Strkey version byte for a muxed contract (`W…`): `22 << 3`. */
const MUXED_CONTRACT_VERSION = 0xb0;

/** Length of a `W…` address in characters (43 bytes of strkey, base32). */
export const MUXED_CONTRACT_ADDRESS_LENGTH = 69;

const CONTRACT_HASH_LENGTH = 32;
const MUXED_ID_LENGTH = 8;
const PAYLOAD_LENGTH = CONTRACT_HASH_LENGTH + MUXED_ID_LENGTH;
const CHECKSUM_LENGTH = 2;

/** The parts of a validated `W…` address. */
export type MuxedContractAddress = {
    /** Raw 32-byte contract hash — the payload of the matching `C…` address. */
    contractHash: Uint8Array;
    /** The 64-bit multiplexing id, as an unsigned integer. */
    id: bigint;
};

/** CRC16-XModem, the checksum Stellar strkeys carry (little-endian, last 2 bytes). */
function crc16Xmodem(bytes: Uint8Array): number {
    let crc = 0x0000;
    for (const byte of bytes) {
        crc ^= byte << 8;
        for (let bit = 0; bit < 8; bit++) {
            crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
        }
    }
    return crc;
}

/** Decode unpadded RFC 4648 base32 (the alphabet strkeys use), or `null`. */
function decodeBase32(value: string): Uint8Array | null {
    const out = new Uint8Array(Math.floor((value.length * 5) / 8));
    let written = 0;
    let buffer = 0;
    let bits = 0;

    for (const char of value) {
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

    return written === out.length ? out : out.subarray(0, written);
}

/**
 * Decode a `W…` muxed contract address into its contract hash and id.
 *
 * Returns `null` for anything that is not one: wrong length, wrong version byte,
 * non-base32 characters, a bad checksum, or an id that does not fit in 64 bits.
 * The checksum is what makes this a real address check rather than a look at the
 * first letter — a mistyped `W…` is rejected, not sent to.
 */
export function decodeMuxedContractAddress(value: string): MuxedContractAddress | null {
    if (value.length !== MUXED_CONTRACT_ADDRESS_LENGTH) return null;

    const raw = decodeBase32(value);
    if (!raw) return null;
    if (raw.length !== 1 + PAYLOAD_LENGTH + CHECKSUM_LENGTH) return null;
    if (raw[0] !== MUXED_CONTRACT_VERSION) return null;

    const body = raw.subarray(0, raw.length - CHECKSUM_LENGTH);
    const checksum = raw[raw.length - 2] | (raw[raw.length - 1] << 8);
    if (crc16Xmodem(body) !== checksum) return null;

    const payload = body.subarray(1);
    let id = 0n;
    for (const byte of payload.subarray(CONTRACT_HASH_LENGTH)) {
        id = (id << 8n) | BigInt(byte);
    }

    return { contractHash: payload.subarray(0, CONTRACT_HASH_LENGTH), id };
}

/**
 * True for a valid `W…` muxed contract address (CAP-84, protocol 30).
 *
 * The address is valid as a Soroban `SCAddress` and as the `MuxedAddress`
 * argument of a Stellar Asset Contract `transfer`; it is never a classic
 * payment destination and never an authorization address.
 */
export function isValidMuxedContractAddress(value: string): boolean {
    return decodeMuxedContractAddress(value) !== null;
}
