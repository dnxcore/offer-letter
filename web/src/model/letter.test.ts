import { describe, expect, it } from 'vitest';
import { hashBytes, hashText, normalise, withReference } from './letter.ts';

describe('the letter hash', () => {
  it('is the SHA-256 that `shasum -a 256` gives for the saved file', async () => {
    // printf 'hello\n' | shasum -a 256
    expect(await hashText('hello')).toBe(
      '5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03',
    );
    expect(await hashBytes(new TextEncoder().encode('hello\n'))).toBe(await hashText('hello'));
  });

  it('ignores line endings and trailing blank lines, and nothing else', async () => {
    expect(normalise('a\r\nb\r\n\n  \n')).toBe('a\nb\n');
    expect(await hashText('Salary: 90,000')).not.toBe(await hashText('Salary: 80,000'));
    expect(await hashText(' a')).not.toBe(await hashText('a'));
  });

  it('adds one random reference line, once', () => {
    const letter = withReference('Dear Neha,');
    expect(letter).toMatch(/^Dear Neha,\n\nReference: [0-9a-f]{32}\n$/);
    expect(withReference(letter)).toBe(letter);
    expect(withReference('Dear Neha,')).not.toBe(letter);
  });
});
