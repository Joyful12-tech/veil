import { buildSep7PayUri, isValidDestination, parseSep7PayUri } from '../sep7';

/** SEP-23 vector: contract CA7QYNF…WDA with muxed id 0. */
const W_ADDRESS = 'WA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAAAWWC';
const CONTRACT = 'CA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUWDA';

describe('isValidDestination with a muxed contract (CAP-84)', () => {
    it('accepts a W… address', () => {
        expect(isValidDestination(W_ADDRESS)).toBe(true);
    });

    it('accepts a bare contract and an account unchanged', () => {
        expect(isValidDestination(CONTRACT)).toBe(true);
        expect(isValidDestination('GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVP2I')).toBe(false);
    });

    it('rejects a W… address with a bad checksum', () => {
        const corrupted = W_ADDRESS.slice(0, -1) + (W_ADDRESS.endsWith('A') ? 'B' : 'A');
        expect(isValidDestination(corrupted)).toBe(false);
    });

    it('rejects a W… address of the wrong length', () => {
        expect(isValidDestination(W_ADDRESS.slice(0, -1))).toBe(false);
    });
});

describe('SEP-7 with a muxed contract destination', () => {
    it('round-trips a pay request to a W… address', () => {
        const uri = buildSep7PayUri({ destination: W_ADDRESS, amount: '1.5', msg: 'invoice 42' });
        const parsed = parseSep7PayUri(uri);
        expect(parsed.destination).toBe(W_ADDRESS);
        expect(parsed.amount).toBe('1.5');
        expect(parsed.msg).toBe('invoice 42');
    });

    it('refuses a pay URI whose W… destination is mistyped', () => {
        const corrupted = W_ADDRESS.slice(0, -1) + (W_ADDRESS.endsWith('A') ? 'B' : 'A');
        expect(() => buildSep7PayUri({ destination: corrupted })).toThrow(/Invalid destination/);
        expect(() =>
            parseSep7PayUri(`web+stellar:pay?destination=${corrupted}&amount=1`),
        ).toThrow(/Invalid destination/);
    });
});
