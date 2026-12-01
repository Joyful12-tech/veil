import {
  isValidMuxedContractAddress,
  decodeMuxedContractAddress,
  isMuxedContractAddress,
  isClassicPaymentDestination,
  stellarDestinationKind,
  isValidStellarAddress,
  isValidDestination,
  MUXED_CONTRACT_UNSUPPORTED_MESSAGE,
  MUXED_CONTRACT_ADDRESS_LENGTH,
  type MuxedContractAddress,
} from '../address';

// A small muxed-account (SEP-2 `M…`) encoder, so the test uses a real,
// checksum-valid vector instead of a guessed one. Reuses the same CRC16-XModem
// and base32 logic as the decoder under test.
const MUXED_ACCOUNT_VERSION = 0x60; // 12 << 3 — the strkey version byte for muxed (med25519) accounts
const EK = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function crc16Xmodem(bytes: Uint8Array): number {
  let crc = 0x0000;
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

function encodeBase32(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < bytes.length; i++) {
    buffer = (buffer << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += EK[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += EK[(buffer << (5 - bits)) & 31];
  }
  return out;
}

function encodeMuxedAccount(publicKey: Uint8Array, id: bigint): string {
  const payload = new Uint8Array(32 + 8);
  payload.set(publicKey, 0);
  let idBuf = id;
  for (let i = 7; i >= 0; i--) {
    payload[32 + i] = Number(idBuf & 0xffn);
    idBuf >>= 8n;
  }
  const body = new Uint8Array(1 + payload.length);
  body[0] = MUXED_ACCOUNT_VERSION;
  body.set(payload, 1);
  const checksum = crc16Xmodem(body);
  const withChecksum = new Uint8Array(body.length + 2);
  withChecksum.set(body, 0);
  withChecksum[body.length] = checksum & 0xff;
  withChecksum[body.length + 1] = (checksum >> 8) & 0xff;
  return encodeBase32(withChecksum);
}

const G_TEST = 'GB3KJPLFUYN5VL6R3GU3EGCGVCKFDSD7BEDX42HWG5BWFKB3KQGJJRMA';

function gKey(): Uint8Array {
  const { StrKey } = require('@stellar/stellar-sdk');
  return StrKey.decodeEd25519PublicKey(G_TEST);
}

// A real SEP-2 muxed account: G_TEST + id 0.
const M_G_TEST_ID_0 = encodeMuxedAccount(gKey(), 0n);

// SEP-23 CAP-84 muxed contract test vectors.
const BASE_CONTRACT = 'CA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUWDA';
const W_ID_0 =
  'WA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAAAWWC';
const W_ID_2_POW_63 =
  'WA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVAAAAAAAAAAAACWJY';

describe('muxedContract (mobile)', () => {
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
      expect(isValidMuxedContractAddress('MA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAABWYX')).toBe(
        false,
      );
    });

    it('rejects a W… of the wrong length', () => {
      expect(isValidMuxedContractAddress(W_ID_0.slice(0, -1))).toBe(false);
      expect(isValidMuxedContractAddress(W_ID_0 + 'A')).toBe(false);
    });

    it('rejects a W… that does not start with W', () => {
      expect(isValidMuxedContractAddress('XA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAAAWWC'))
        .toBe(false);
    });

    it('rejects a W… with a corrupted checksum', () => {
      const corrupted = W_ID_0.slice(0, -1) + 'A';
      expect(isValidMuxedContractAddress(corrupted)).toBe(false);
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

      // The contract hash encodes to the base C… address.
      const { StrKey } = require('@stellar/stellar-sdk');
      expect(StrKey.encodeContract(decoded!.contractHash)).toBe(BASE_CONTRACT);
    });

    it('decodes the id-2^63 vector to 9223372036854775808', () => {
      const decoded = decodeMuxedContractAddress(W_ID_2_POW_63);
      expect(decoded).not.toBeNull();
      expect(decoded!.id).toBe(9223372036854775808n);
    });

    it('returns null for a non-W… address', () => {
      expect(decodeMuxedContractAddress('GB3KJPLFUYN5VL6R3GU3EGCGVCKFDSD7BEDX42HWG5BWFKB3KQGJJRMA')).toBeNull();
      expect(decodeMuxedContractAddress(BASE_CONTRACT)).toBeNull();
    });

    it('returns null for a W… with a corrupted checksum', () => {
      const corrupted = W_ID_0.slice(0, -1) + 'A';
      expect(decodeMuxedContractAddress(corrupted)).toBeNull();
    });
  });

  describe('stellarDestinationKind', () => {
    it('classifies a W… as muxed-contract', () => {
      expect(stellarDestinationKind(W_ID_0)).toBe('muxed-contract');
      expect(stellarDestinationKind(W_ID_2_POW_63)).toBe('muxed-contract');
    });

    it('classifies a G… as account', () => {
      expect(stellarDestinationKind('GB3KJPLFUYN5VL6R3GU3EGCGVCKFDSD7BEDX42HWG5BWFKB3KQGJJRMA')).toBe(
        'account',
      );
    });

    it('classifies a C… as contract', () => {
      expect(stellarDestinationKind(BASE_CONTRACT)).toBe('contract');
    });

    it('classifies a derived M… as muxed-account', () => {
      expect(stellarDestinationKind(M_G_TEST_ID_0)).toBe('muxed-account');
    });

    it('returns null for a non-address', () => {
      expect(stellarDestinationKind('not-an-address')).toBeNull();
    });
  });

  describe('isValidStellarAddress', () => {
    it('accepts a W… address', () => {
      expect(isValidStellarAddress(W_ID_0)).toBe(true);
      expect(isValidStellarAddress(W_ID_2_POW_63)).toBe(true);
    });

    it('accepts the classic kinds', () => {
      expect(isValidStellarAddress('GB3KJPLFUYN5VL6R3GU3EGCGVCKFDSD7BEDX42HWG5BWFKB3KQGJJRMA')).toBe(true);
      expect(isValidStellarAddress(BASE_CONTRACT)).toBe(true);
      expect(isValidStellarAddress(M_G_TEST_ID_0)).toBe(true);
    });

    it('rejects a non-address', () => {
      expect(isValidStellarAddress('not-an-address')).toBe(false);
      expect(isValidStellarAddress('')).toBe(false);
    });
  });

  describe('isMuxedContractAddress', () => {
    it('is true only for W…', () => {
      expect(isMuxedContractAddress(W_ID_0)).toBe(true);
      expect(isMuxedContractAddress(W_ID_2_POW_63)).toBe(true);
      expect(isMuxedContractAddress('GB3KJPLFUYN5VL6R3GU3EGCGVCKFDSD7BEDX42HWG5BWFKB3KQGJJRMA')).toBe(false);
      expect(isMuxedContractAddress(BASE_CONTRACT)).toBe(false);
      expect(isMuxedContractAddress('MA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAABWYX')).toBe(
        false,
      );
    });
  });

  describe('isClassicPaymentDestination', () => {
    it('is true for G… and M… only', () => {
      expect(isClassicPaymentDestination('GB3KJPLFUYN5VL6R3GU3EGCGVCKFDSD7BEDX42HWG5BWFKB3KQGJJRMA')).toBe(
        true,
      );
      expect(isClassicPaymentDestination(M_G_TEST_ID_0)).toBe(true);
      expect(isClassicPaymentDestination(BASE_CONTRACT)).toBe(false);
      expect(isClassicPaymentDestination(W_ID_0)).toBe(false);
      expect(isClassicPaymentDestination(W_ID_2_POW_63)).toBe(false);
    });
  });

  describe('isValidDestination (includes federation)', () => {
    it('accepts a W… address', () => {
      expect(isValidDestination(W_ID_0)).toBe(true);
    });

    it('accepts a federated address', () => {
      expect(isValidDestination('bob*stellar.org')).toBe(true);
    });

    it('rejects a bare non-address', () => {
      expect(isValidDestination('not-an-address')).toBe(false);
    });
  });

  describe('MUXED_CONTRACT_UNSUPPORTED_MESSAGE', () => {
    it('is a non-empty string naming the muxed contract limitation', () => {
      expect(typeof MUXED_CONTRACT_UNSUPPORTED_MESSAGE).toBe('string');
      expect(MUXED_CONTRACT_UNSUPPORTED_MESSAGE.length).toBeGreaterThan(0);
      expect(MUXED_CONTRACT_UNSUPPORTED_MESSAGE).toContain('W…');
      expect(MUXED_CONTRACT_UNSUPPORTED_MESSAGE).toContain('muxed contract');
    });
  });

  describe('MUXED_CONTRACT_ADDRESS_LENGTH', () => {
    it('is 69', () => {
      expect(MUXED_CONTRACT_ADDRESS_LENGTH).toBe(69);
    });
  });

  describe('assertPayableDestination semantics (sendPayment integration)', () => {
    // The real assertPayableDestination lives in sendPayment.ts, but this test
    // describes the contract the send form depends on: a W… is valid but not
    // payable, and the refusal names the limitation rather than calling it invalid.

    it('a W… is a valid Stellar address but not a classic payment destination', () => {
      expect(isValidStellarAddress(W_ID_0)).toBe(true);
      expect(isClassicPaymentDestination(W_ID_0)).toBe(false);
      expect(isMuxedContractAddress(W_ID_0)).toBe(true);
    });

    it('the unsupported message is what sendPayment would throw', () => {
      // Mirror of sendPayment.assertPayableDestination: it throws
      // MUXED_CONTRACT_UNSUPPORTED_MESSAGE for a W….
      const throwIfMuxed = (to: string) => {
        if (isMuxedContractAddress(to))
          throw new Error(MUXED_CONTRACT_UNSUPPORTED_MESSAGE);
      };
      expect(() => throwIfMuxed(W_ID_0)).toThrow(MUXED_CONTRACT_UNSUPPORTED_MESSAGE);
      expect(() => throwIfMuxed(W_ID_0)).toThrow(
        /cannot build yet/i,
      );
      // A classic destination does not throw.
      expect(() => throwIfMuxed('GB3KJPLFUYN5VL6R3GU3EGCGVCKFDSD7BEDX42HWG5BWFKB3KQGJJRMA')).not.toThrow();
    });
  });
});
