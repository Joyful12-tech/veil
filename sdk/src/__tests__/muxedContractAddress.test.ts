import { decodeMuxedContractAddress, isValidMuxedContractAddress } from '../muxedContractAddress';

/**
 * Test vectors from SDF's SEP-23 (`Muxed contracts (W...)`), so this decoder is
 * checked against the same bytes other Stellar SDKs are, not against itself.
 */
const CONTRACT = 'CA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUWDA';
const HASH_HEX = '3f0c34bf93ad0d9971d04ccc90f705511c838aad9734a4a2fb0d7a03fc7fe89a';
const W_ID_0 = 'WA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAAAWWC';
const W_ID_MAX_SIGNED = 'WA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVAAAAAAAAAAAACWJY';

describe('isValidMuxedContractAddress', () => {
    it('accepts the SEP-23 vectors', () => {
        expect(isValidMuxedContractAddress(W_ID_0)).toBe(true);
        expect(isValidMuxedContractAddress(W_ID_MAX_SIGNED)).toBe(true);
    });

    it('is 69 characters, one more payload byte than a contract', () => {
        expect(W_ID_0).toHaveLength(69);
        expect(CONTRACT).toHaveLength(56);
    });

    it('rejects an address whose checksum is wrong', () => {
        const corrupted = W_ID_0.slice(0, -1) + (W_ID_0.endsWith('A') ? 'B' : 'A');
        expect(corrupted).toHaveLength(69);
        expect(isValidMuxedContractAddress(corrupted)).toBe(false);
    });

    it('rejects a different strkey type that happens to be 69 characters', () => {
        // Right length, right alphabet, wrong version byte: an M… address padded.
        const notW = 'M' + W_ID_0.slice(1);
        expect(isValidMuxedContractAddress(notW)).toBe(false);
    });

    it('rejects a bare contract, a truncated address, junk and empty input', () => {
        expect(isValidMuxedContractAddress(CONTRACT)).toBe(false);
        expect(isValidMuxedContractAddress(W_ID_0.slice(0, -1))).toBe(false);
        expect(isValidMuxedContractAddress(`${W_ID_0}AAAA`)).toBe(false);
        expect(isValidMuxedContractAddress('W'.repeat(69))).toBe(false);
        expect(isValidMuxedContractAddress('')).toBe(false);
    });
});

describe('decodeMuxedContractAddress', () => {
    it('recovers the base contract hash and the id', () => {
        const decoded = decodeMuxedContractAddress(W_ID_0);
        expect(decoded).not.toBeNull();
        expect(Buffer.from(decoded!.contractHash).toString('hex')).toBe(HASH_HEX);
        expect(decoded!.id).toBe(0n);
    });

    it('reads an id above the signed 64-bit range as unsigned', () => {
        const decoded = decodeMuxedContractAddress(W_ID_MAX_SIGNED);
        expect(decoded).not.toBeNull();
        expect(decoded!.id).toBe(9223372036854775808n);
        expect(Buffer.from(decoded!.contractHash).toString('hex')).toBe(HASH_HEX);
    });

    it('returns null rather than a partial decode', () => {
        expect(decodeMuxedContractAddress(W_ID_0.slice(0, 68))).toBeNull();
        expect(decodeMuxedContractAddress(`${W_ID_0.slice(0, 68)}0`)).toBeNull();
    });
});
