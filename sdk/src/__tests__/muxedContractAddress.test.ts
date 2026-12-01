import {
  isValidMuxedContractAddress,
  decodeMuxedContractAddress,
  MUXED_CONTRACT_ADDRESS_LENGTH,
  type MuxedContractAddress,
} from '../muxedContractAddress';

// ── SEP-23 muxed contract test vectors ──────────────────────────────────────────
// Source: SEP-23 (https://github.com/stellar/sep-23) — muxed account / contract
// test vectors, re-derived for the CAP-84 `W…` strkey envelope (version byte
// `0xB0`, 32-byte contract hash + big-endian u64 id, CRC16-XModem).

const BASE_CONTRACT = 'CA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUWDA';

/** id = 0 — the lowest id. Contract: ${BASE_CONTRACT}. */
const W_ID_0 =
  'WA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAAAWWC';

/** id = 2^63 = 9223372036854775808 — the largest-magnitude negative-compatible id. */
const W_ID_2_POW_63 =
  'WA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVAAAAAAAAAAAACWJY';

describe('muxedContractAddress', () => {
  describe('isValidMuxedContractAddress', () => {
    it('accepts a valid W… address with id 0', () => {
      expect(isValidMuxedContractAddress(W_ID_0)).toBe(true);
    });

    it('accepts a valid W… address with id 2^63', () => {
      expect(isValidMuxedContractAddress(W_ID_2_POW_63)).toBe(true);
    });

    it('rejects a classic G… account address', () => {
      expect(isValidMuxedContractAddress('GB3KJPLFUYN5VL6R3GU3EGCGVCKFDSD7BEDX42HWG5BWFKB3KQGJJRMA')).toBe(
        false,
      );
    });

    it('rejects a classic C… contract address', () => {
      expect(isValidMuxedContractAddress(BASE_CONTRACT)).toBe(false);
    });

    it('rejects an M… muxed account address', () => {
      // An M… address (SEP-2 muxed account, version 0x40) is not a W… address.
      expect(isValidMuxedContractAddress('MA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAABWYX')).toBe(
        false,
      );
    });

    it('rejects a W… of the wrong length', () => {
      // 68 chars: one short.
      expect(isValidMuxedContractAddress(W_ID_0.slice(0, -1))).toBe(false);
      // 70 chars: one long.
      expect(isValidMuxedContractAddress(W_ID_0 + 'A')).toBe(false);
    });

    it('rejects a W… that does not start with W', () => {
      expect(isValidMuxedContractAddress('XA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAAAWWC')).toBe(
        false,
      );
    });

    it('rejects a W… with a corrupted checksum', () => {
      // Flip the last base32 character, which changes the decoded payload and
      // therefore the CRC. The length and first letter survive, so this is a
      // real checksum rejection, not a length/first-letter one.
      const corrupted = W_ID_0.slice(0, -1) + 'A';
      expect(isValidMuxedContractAddress(corrupted)).toBe(false);
    });

    it('rejects an arbitrary string', () => {
      expect(isValidMuxedContractAddress('not-a-stellar-address')).toBe(false);
    });

    it('rejects an empty string', () => {
      expect(isValidMuxedContractAddress('')).toBe(false);
    });
  });

  describe('decodeMuxedContractAddress', () => {
    it('decodes the id-0 vector to the expected contract hash and id', () => {
      const decoded = decodeMuxedContractAddress(W_ID_0);
      expect(decoded).not.toBeNull();
      expect(decoded!.id).toBe(0n);

      // The contract hash is the 32-byte payload that, base32-encoded with
      // version byte 0x01 (contract strkey), yields BASE_CONTRACT.
      const contractHash = Buffer.from(decoded!.contractHash);
      // Re-encode the contract hash as a C… address and compare.
      const { StrKey } = require('@stellar/stellar-sdk');
      expect(StrKey.encodeContract(decoded!.contractHash)).toBe(BASE_CONTRACT);
    });

    it('decodes the id-2^63 vector to 9223372036854775808 with the same contract hash as id 0', () => {
      const decoded = decodeMuxedContractAddress(W_ID_2_POW_63);
      expect(decoded).not.toBeNull();
      expect(decoded!.id).toBe(9223372036854775808n);

      // The contract hash is identical to the id-0 vector's contract hash —
      // both W… addresses are built on the same base contract.
      const id0 = decodeMuxedContractAddress(W_ID_0);
      expect(id0).not.toBeNull();
      expect(Buffer.from(decoded!.contractHash)).toEqual(
        Buffer.from(id0!.contractHash),
      );
    });

    it('returns null for a non-W… address', () => {
      expect(decodeMuxedContractAddress('GB3KJPLFUYN5VL6R3GU3EGCGVCKFDSD7BEDX42HWG5BWFKB3KQGJJRMA')).toBeNull();
      expect(decodeMuxedContractAddress(BASE_CONTRACT)).toBeNull();
    });

    it('returns null for a W… with a corrupted checksum', () => {
      const corrupted = W_ID_0.slice(0, -1) + 'A';
      expect(decodeMuxedContractAddress(corrupted)).toBeNull();
    });

    it('returns null for a W… of the wrong length', () => {
      expect(decodeMuxedContractAddress(W_ID_0.slice(0, -1))).toBeNull();
      expect(decodeMuxedContractAddress(W_ID_0 + 'A')).toBeNull();
    });

    it('preserves the id as a bigint for large values', () => {
      const decoded = decodeMuxedContractAddress(W_ID_2_POW_63);
      expect(decoded).not.toBeNull();
      // Verify the id round-trips through BigInt arithmetic.
      expect(decoded!.id & 0xffffffffn).toBe(0n);
      expect(decoded!.id >> 32n).toBe(2147483648n);
    });
  });

  describe('MUXED_CONTRACT_ADDRESS_LENGTH', () => {
    it('is 69', () => {
      expect(MUXED_CONTRACT_ADDRESS_LENGTH).toBe(69);
    });
  });

  describe('cross-check with the SDK strkey module', () => {
    it('the base contract hash round-trips through StrKey.encodeContract', () => {
      const decoded = decodeMuxedContractAddress(W_ID_0);
      expect(decoded).not.toBeNull();
      const { StrKey } = require('@stellar/stellar-sdk');
      // A muxed contract sits on a contract; the contract hash should encode to
      // the base C… address.
      expect(StrKey.encodeContract(decoded!.contractHash)).toBe(BASE_CONTRACT);
      expect(StrKey.isValidContract(BASE_CONTRACT)).toBe(true);
    });
  });
});
