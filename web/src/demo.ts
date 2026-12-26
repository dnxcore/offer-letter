// Sets up both sides in one browser with real testnet transactions, so one person can try an offer
// from each end.
import { exists, fund } from './chain/client.ts';
import * as chain from './chain/offers.ts';
import { DEPLOYMENT } from './deployment.ts';
import { hashText, withReference } from './model/letter.ts';
import { parseDollars } from './model/money.ts';
import { nextMonday, sampleLetter } from './model/sample.ts';
import { createTestAccount, restore, saveLetter, type Person } from './session.ts';
import type { Role } from './model/offer.ts';

export const DEMO_FEE = parseDollars('2000')!;

export type Scenario = 'monday' | 'soon';

/** A test account that can pay fees: the saved one, or a new one. */
async function person(role: Role): Promise<Person> {
  const saved = restore(role);
  if (saved?.kind === 'test key') {
    if (!(await exists(saved.signer.publicKey))) await fund(saved.signer.publicKey);
    return saved;
  }
  return createTestAccount(role);
}

/**
 * `monday`: an offer on the real-week contract, starting next Monday, for trying a withdrawal.
 * `soon`: an offer on the demo-clock contract, starting in three minutes, for trying a normal
 * start or a silent employer.
 */
export async function setUpDemo(
  scenario: Scenario,
  step: (text: string) => void,
): Promise<{ contract: string; id: number }> {
  step('Making two test accounts on testnet');
  const [employer, candidate] = await Promise.all([person('employer'), person('candidate')]);

  if ((await chain.balanceOf(DEPLOYMENT.token.contract, employer.signer.publicKey)) < DEMO_FEE) {
    step('Giving the employer 5,000 test dollars');
    await chain.drip(employer.signer, DEPLOYMENT.faucet);
  }

  const now = Math.floor(Date.now() / 1000);
  const contract = scenario === 'monday' ? DEPLOYMENT.contracts.real : DEPLOYMENT.contracts.demo;
  const start = scenario === 'monday' ? Math.floor(nextMonday().getTime() / 1000) : now + 180;
  const letter = withReference(sampleLetter(new Date(start * 1000)));
  const letterHash = await hashText(letter);
  saveLetter(letterHash, letter);

  step('Posting the offer and locking $2,000');
  const { id } = await chain.post(employer.signer, contract, {
    candidate: candidate.signer.publicKey,
    letterHash,
    fee: DEMO_FEE,
    start,
    acceptBy: scenario === 'monday' ? Math.min(now + 5 * 86_400, start) : start,
  });
  return { contract, id };
}
