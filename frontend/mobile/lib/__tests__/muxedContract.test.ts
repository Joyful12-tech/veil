import { Keypair, StrKey } from '@stellar/stellar-sdk';

import {
  MUXED_CONTRACT_UNSUPPORTED_MESSAGE,
  decodeMuxedContractAddress,
  isClassicPaymentDestination,
  isMuxedContractAddress,
  isValidDestination,
  isValidStellarAddress,
  stellarDestinationKind,
} from '../address';
import { assertPayableDestination, sendPayment, validateSend } from '../sendPayment';
import { looksLikeStellarAddress } from '../sep7';

/** SEP-23 vector: contract CA7QYNF…WDA with muxed id 0. */
const W_ADDRESS = 'WA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAAAWWC';
const W_HASH_HEX = '3f0c34bf93ad0d9971d04ccc90f705511c838aad9734a4a2fb0d7a03fc7fe89a';
const CONTRACT = 'CA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUWDA';
const ACCOUNT = Keypair.random().publicKey();

describe('destination kind (CAP-84)', () => {
  it('classifies each strkey type', () => {
    expect(stellarDestinationKind(ACCOUNT)).toBe('account');
    expect(stellarDestinationKind(StrKey.encodeMed25519PublicKey(Buffer.alloc(40, 3)))).toBe('muxed-account');
    expect(stellarDestinationKind(CONTRACT)).toBe('contract');
    expect(stellarDestinationKind(W_ADDRESS)).toBe('muxed-contract');
  });

  it('accepts W… as a valid address but not as a classic payment destination', () => {
    expect(isValidStellarAddress(W_ADDRESS)).toBe(true);
    expect(isValidDestination(W_ADDRESS)).toBe(true);
    expect(isValidDestination(`  ${W_ADDRESS}  `)).toBe(true);
    expect(isMuxedContractAddress(W_ADDRESS)).toBe(true);
    expect(isClassicPaymentDestination(W_ADDRESS)).toBe(false);
  });

  it('does not treat a bare contract as a muxed contract', () => {
    expect(isMuxedContractAddress(CONTRACT)).toBe(false);
    expect(isClassicPaymentDestination(CONTRACT)).toBe(false);
  });

  it('rejects a mistyped W… address on its checksum, not its first letter', () => {
    const corrupted = W_ADDRESS.slice(0, -1) + (W_ADDRESS.endsWith('A') ? 'B' : 'A');
    expect(corrupted).toHaveLength(69);
    expect(isValidStellarAddress(corrupted)).toBe(false);
    expect(isMuxedContractAddress(corrupted)).toBe(false);
  });

  it('decodes the base contract hash and id from the SEP-23 vector', () => {
    const decoded = decodeMuxedContractAddress(W_ADDRESS);
    expect(decoded).not.toBeNull();
    expect(Buffer.from(decoded!.contractHash).toString('hex')).toBe(W_HASH_HEX);
    expect(StrKey.encodeContract(Buffer.from(decoded!.contractHash))).toBe(CONTRACT);
    expect(decoded!.id).toBe(0n);
  });
});

describe('scanned QR values', () => {
  it('recognises a W… address as an address, not as a URI', () => {
    expect(looksLikeStellarAddress(W_ADDRESS)).toBe(true);
    expect(looksLikeStellarAddress(CONTRACT)).toBe(true);
    expect(looksLikeStellarAddress(ACCOUNT)).toBe(true);
    expect(looksLikeStellarAddress(W_ADDRESS.slice(0, -1))).toBe(false);
  });
});

describe('the send form', () => {
  it('accepts a W… address as a valid recipient', () => {
    expect(validateSend(W_ADDRESS, '1').recipient).toBeUndefined();
    expect(validateSend(`${W_ADDRESS}`, '1').recipient).toBeUndefined();
  });

  it('still rejects a mistyped W… address', () => {
    const corrupted = W_ADDRESS.slice(0, -1) + (W_ADDRESS.endsWith('A') ? 'B' : 'A');
    expect(validateSend(corrupted, '1').recipient).toBeDefined();
  });
});

describe('paying a W… address', () => {
  it('refuses by name, not as an invalid address, and before any network call', async () => {
    const signer = { publicKey: ACCOUNT, sign: jest.fn() };
    const fetchSpy = jest.spyOn(global, 'fetch' as never).mockImplementation((() => {
      throw new Error('network must not be touched');
    }) as never);

    let error: unknown = null;
    try {
      await sendPayment(W_ADDRESS, '1', signer);
    } catch (err) {
      error = err;
    } finally {
      fetchSpy.mockRestore();
    }

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(MUXED_CONTRACT_UNSUPPORTED_MESSAGE);
    expect((error as Error).message).not.toMatch(/invalid/i);
    expect(signer.sign).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('assertPayableDestination passes every other destination through', () => {
    expect(() => assertPayableDestination(CONTRACT)).not.toThrow();
    expect(() => assertPayableDestination(ACCOUNT)).not.toThrow();
    expect(() => assertPayableDestination(W_ADDRESS)).toThrow(MUXED_CONTRACT_UNSUPPORTED_MESSAGE);
  });
});
