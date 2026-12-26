import { describe, expect, it } from 'vitest';
import { trust } from './trust.ts';

const known = { offerWasm: 'abc', token: { contract: 'CDOLLAR' } };

describe('signing for a contract named in a link', () => {
  it('needs both the recorded code and the recorded token', () => {
    expect(trust(known, 'abc', 'CDOLLAR').signable).toBe(true);
    expect(trust(known, 'def', 'CDOLLAR').signable).toBe(false);
    expect(trust(known, 'abc', 'CFAKE').signable).toBe(false);
  });
});
