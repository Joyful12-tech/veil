import {
  isValidDestination,
  parseSep7QrValue,
  parseSep7PayUri,
  buildSep7PayUri,
  Sep7Error,
} from '../sep7';

// SEP-23 CAP-84 muxed contract test vectors.
const BASE_CONTRACT = 'CA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUWDA';
const W_ID_0 =
  'WA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJUAAAAAAAAAAAAAWWC';
const W_ID_2_POW_63 =
  'WA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVAAAAAAAAAAAACWJY';

describe('sep7 muxed contract', () => {
  describe('isValidDestination', () => {
    it('accepts a W… muxed contract address with id 0', () => {
      expect(isValidDestination(W_ID_0)).toBe(true);
    });

    it('accepts a W… muxed contract address with id 2^63', () => {
      expect(isValidDestination(W_ID_2_POW_63)).toBe(true);
    });

    it('still accepts a classic G… account', () => {
      expect(isValidDestination('GB3KJPLFUYN5VL6R3GU3EGCGVCKFDSD7BEDX42HWG5BWFKB3KQGJJRMA')).toBe(
        true,
      );
    });

    it('still accepts a classic C… contract', () => {
      expect(isValidDestination(BASE_CONTRACT)).toBe(true);
    });
  });

  describe('parseSep7QrValue', () => {
    it('accepts a bare W… address (id 0) as a pay request with no amount', () => {
      const result = parseSep7QrValue(W_ID_0);
      expect(result).toEqual({ destination: W_ID_0 });
    });

    it('accepts a bare W… address (id 2^63) as a pay request with no amount', () => {
      const result = parseSep7QrValue(W_ID_2_POW_63);
      expect(result).toEqual({ destination: W_ID_2_POW_63 });
    });

    it('accepts a W… address inside a SEP-7 pay URI', () => {
      const uri = buildSep7PayUri({
        destination: W_ID_0,
        amount: '1.5',
      });
      expect(uri).toContain(`destination=${encodeURIComponent(W_ID_0)}`);
      const parsed = parseSep7PayUri(uri);
      expect(parsed.destination).toBe(W_ID_0);
      expect(parsed.amount).toBe('1.5');
    });

    it('rejects building a SEP-7 pay URI whose W… destination is mistyped', () => {
      // A mistyped W… (wrong checksum) is not a valid destination, so
      // buildSep7PayUri — which validates the destination — refuses to build
      // the URI at all.
      const corrupted = W_ID_0.slice(0, -1) + 'A';
      expect(() =>
        buildSep7PayUri({ destination: corrupted, amount: '1' }),
      ).toThrow(/Invalid destination address/);
    });

    it('a well-formed W… destination builds and parses back cleanly', () => {
      const uri = buildSep7PayUri({
        destination: W_ID_0,
        amount: '1',
      });
      const parsed = parseSep7PayUri(uri);
      expect(parsed.destination).toBe(W_ID_0);
      expect(parsed.amount).toBe('1');
    });
  });

  describe('buildSep7PayUri', () => {
    it('builds a pay URI for a W… destination', () => {
      const uri = buildSep7PayUri({
        destination: W_ID_0,
        amount: '0.0000001',
        msg: 'test payment to a muxed contract',
      });
      expect(uri).toMatch(/^web\+stellar:pay\?/);
      expect(uri).toContain(`destination=${encodeURIComponent(W_ID_0)}`);
      expect(uri).toContain('amount=0.0000001');
      expect(uri).toContain('msg=test%20payment%20to%20a%20muxed%20contract');
    });

    it('throws for a mistyped W… destination', () => {
      const corrupted = W_ID_0.slice(0, -1) + 'A';
      expect(() => buildSep7PayUri({ destination: corrupted })).toThrow(
        /Invalid destination address/i,
      );
    });
  });

  describe('round-trip through the SEP-7 parser', () => {
    it('a W… address survives a parse → build round trip', () => {
      const original = W_ID_2_POW_63;
      const uri = buildSep7PayUri({ destination: original, amount: '2.0' });
      const parsed = parseSep7PayUri(uri);
      expect(parsed.destination).toBe(original);
      expect(parsed.amount).toBe('2.0');
    });
  });
});
