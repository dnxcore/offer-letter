import { describe, expect, it } from 'vitest';
import { explain } from './errors.ts';

describe('a refused transaction', () => {
  it('names the contract’s reason', () => {
    const error = explain('HostError: Error(Contract, #8)\n\nEvent log (newest first): …');
    expect(error.code).toBe(8);
    expect(error.message).toBe('It is too early for this.');
  });

  it('does not mistake the token’s error numbers for the contract’s', () => {
    const short = 'HostError: Error(Contract, #10)\n… balance is not sufficient to spend …';
    expect(explain(short).message).toBe('There is not enough money in this account for that.');
    const line = 'HostError: Error(Contract, #13)\n… trustline entry is missing for account …';
    expect(explain(line).message).toContain('no trustline');
  });

  it('passes on the first line of anything else', () => {
    expect(explain('HostError: Error(Auth, InvalidAction)\nmore').message).toBe(
      'The network refused the transaction: HostError: Error(Auth, InvalidAction)',
    );
  });
});
