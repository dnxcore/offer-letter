/** The contract's error numbers, from `contracts/offer/src/types.rs`, in plain words. */
export const OFFER_ERRORS: Record<number, string> = {
  1: 'There is no offer with that number on this contract.',
  2: 'The break fee has to be more than zero.',
  3: 'Check the dates. The start must be in the future and within a year, a new date must differ from the old one, and the accept-by time cannot be after the start.',
  4: 'The employer and the candidate must be two different accounts.',
  5: 'The offer has moved on, so this is no longer possible. Reload to see where it stands.',
  6: 'The time to accept this offer has passed.',
  7: 'The letter or the start date on chain is not what you were shown. Reload and check again.',
  8: 'It is too early for this.',
  9: 'The time for this has passed.',
  10: 'This account is neither the employer nor the candidate on this offer.',
  11: 'One side has already confirmed the start, so the silence rule does not apply.',
  12: 'The split has to be between zero and the whole fee.',
};

export class ChainError extends Error {
  /** The contract's own error number, when it was the offer contract that said no. */
  readonly code: number | null;

  constructor(message: string, code: number | null = null) {
    super(message);
    this.name = 'ChainError';
    this.code = code;
  }
}

/**
 * Turns a failed simulation into something a person can read.
 *
 * The offer contract numbers its errors from 1 to 12, and the token it calls numbers its own from
 * 1 too, so the diagnostic text is checked for the token's words first.
 */
export function explain(raw: string): ChainError {
  if (/balance is not sufficient|balance is not within the allowed range/i.test(raw)) {
    return new ChainError('There is not enough money in this account for that.');
  }
  if (/trustline entry is missing/i.test(raw)) {
    return new ChainError(
      'The receiving account has no trustline for the dollar, so it cannot be paid. It needs to add one first.',
    );
  }
  const found = /Error\(Contract, #(\d+)\)/.exec(raw);
  const code = found ? Number(found[1]) : null;
  const known = code === null ? undefined : OFFER_ERRORS[code];
  if (known) return new ChainError(known, code);
  return new ChainError(`The network refused the transaction: ${raw.split('\n')[0] ?? raw}`);
}
