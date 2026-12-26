import { describe, expect, it } from 'vitest';
import { dollars, parseDollars } from './money.ts';
import { span, until } from './time.ts';

describe('money', () => {
  it('reads and writes dollars in the token’s seven decimals', () => {
    expect(parseDollars('2,000')).toBe(20_000_000_000n);
    expect(parseDollars('$1500.5')).toBe(15_005_000_000n);
    expect(dollars(20_000_000_000n)).toBe('$2,000.00');
    expect(dollars(15_005_000_000n)).toBe('$1,500.50');
  });

  it('refuses nothing, negatives and fractions of a cent', () => {
    for (const bad of ['', '0', '-5', '1.234', 'abc', '1e3']) expect(parseDollars(bad)).toBeNull();
  });
});

describe('spans of time', () => {
  it('name a real week and a demo week', () => {
    expect(span(604_800)).toBe('7 days');
    expect(span(60)).toBe('1 minute');
  });

  it('count down', () => {
    expect(until(65)).toBe('1 min 05 s');
    expect(until(-3)).toBe('0 min 00 s');
    expect(until(90_000)).toBe('1 d 1 h');
  });
});
