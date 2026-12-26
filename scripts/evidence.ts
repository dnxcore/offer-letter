// Runs every way an offer can end on testnet and records the transactions, so that anyone can
// check them with `npm run verify`. Takes about five minutes: two endings wait out a demo "week".
import { writeFileSync } from 'node:fs';
import { ledgerTime, sleep } from '../web/src/chain/client.ts';
import * as chain from '../web/src/chain/offers.ts';
import { DEPLOYMENT } from '../web/src/deployment.ts';
import { sampleLetter } from '../web/src/model/sample.ts';
import { hashText, withReference } from '../web/src/model/letter.ts';
import { parseDollars } from '../web/src/model/money.ts';
import type { Offer } from '../web/src/model/offer.ts';
import { newAccount } from './lib.ts';

const { real, demo } = DEPLOYMENT.contracts;
const FEE = parseDollars('2000')!;
const DAY = 86_400;

interface Step {
  step: string;
  hash: string;
}
export interface Run {
  title: string;
  contract: string;
  offer: number;
  status: string;
  paidToCandidate: string;
  transactions: Step[];
}

const runs: Run[] = [];
const [employer, candidate] = await Promise.all([newAccount(), newAccount()]);
await chain.drip(employer, DEPLOYMENT.faucet);
await chain.drip(employer, DEPLOYMENT.faucet);
await chain.drip(employer, DEPLOYMENT.faucet);

interface Story {
  offer: () => Promise<Offer>;
  do: (step: string, send: () => Promise<{ hash: string }>) => Promise<void>;
  /** Waits until the ledger's clock passes `time`. */
  wait: (time: number) => Promise<void>;
}

async function story(
  title: string,
  contract: string,
  startIn: number,
  play: (s: Story) => Promise<void>,
): Promise<void> {
  console.log(title);
  const now = await ledgerTime();
  const start = now + startIn;
  const letter = withReference(sampleLetter(new Date(start * 1000)));
  const posted = await chain.post(employer, contract, {
    candidate: candidate.publicKey,
    letterHash: await hashText(letter),
    fee: FEE,
    start,
    acceptBy: Math.min(start, now + 7 * DAY),
  });
  const transactions: Step[] = [{ step: 'Post the offer and lock $2,000', hash: posted.hash }];
  console.log(`  offer ${posted.id}: ${posted.hash}`);

  await play({
    offer: () => chain.readOffer(contract, posted.id),
    async do(step, send) {
      const { hash } = await send();
      transactions.push({ step, hash });
      console.log(`  ${step}: ${hash}`);
    },
    async wait(time) {
      while ((await ledgerTime()) < time + 2) await sleep(3000);
    },
  });

  const offer = await chain.readOffer(contract, posted.id);
  runs.push({
    title,
    contract,
    offer: posted.id,
    status: offer.status,
    paidToCandidate: String(offer.paidToCandidate),
    transactions,
  });
}

const accept = async (s: Story, contract: string) => {
  const offer = await s.offer();
  await s.do('Candidate accepts', () => chain.accept(candidate, contract, offer));
};

await story('Withdrawn: the candidate is paid at once', real, 9 * DAY, async (s) => {
  await accept(s, real);
  const { id } = await s.offer();
  await s.do('Employer withdraws; $2,000 reaches the candidate', () =>
    chain.withdraw(employer, real, id),
  );
});

await story('Started: both confirm and the fee goes back', demo, 45, async (s) => {
  await accept(s, demo);
  const { id, start } = await s.offer();
  await s.wait(start);
  await s.do('Employer confirms the start', () => chain.confirmStart(employer, demo, id));
  await s.do('Candidate confirms; $2,000 returns to the employer', () =>
    chain.confirmStart(candidate, demo, id),
  );
});

await story('Silent employer: the candidate claims (demo week)', demo, 45, async (s) => {
  await accept(s, demo);
  const { id, start } = await s.offer();
  await s.wait(start + 60);
  await s.do('A “week” of silence later, the candidate claims $2,000', () =>
    chain.claim(candidate, demo, id),
  );
});

await story('Disputed start, then a split both agree', demo, 45, async (s) => {
  await accept(s, demo);
  const { id, start } = await s.offer();
  await s.wait(start);
  await s.do('Employer reports a no-show; the money stays locked', () =>
    chain.reportNoShow(employer, demo, id),
  );
  await s.do('Candidate proposes half each', () =>
    chain.proposeSplit(candidate, demo, id, FEE / 2n),
  );
  await s.do('Employer agrees; $1,000 goes each way', () =>
    chain.proposeSplit(employer, demo, id, FEE / 2n),
  );
});

await story('Candidate backs out after the date was moved', real, 20 * DAY, async (s) => {
  await accept(s, real);
  const { id, start } = await s.offer();
  await s.do('Employer asks to start a week later', () =>
    chain.proposeStart(employer, real, id, start + 7 * DAY),
  );
  await s.do('Candidate agrees; the date moves', () =>
    chain.proposeStart(candidate, real, id, start + 7 * DAY),
  );
  await s.do('Candidate backs out; $2,000 returns to the employer', () =>
    chain.backOut(candidate, real, id),
  );
});

await story('Never accepted: the employer cancels', real, 30 * DAY, async (s) => {
  const { id } = await s.offer();
  await s.do('Employer cancels; $2,000 returns', () => chain.cancel(employer, real, id));
});

await story('Open and accepted on the real-week contract', real, 60 * DAY, async (s) => {
  await accept(s, real);
});

writeFileSync(
  'deployments/testnet-evidence.json',
  `${JSON.stringify(
    {
      recordedAt: new Date().toISOString(),
      employer: employer.publicKey,
      candidate: candidate.publicKey,
      runs,
    },
    null,
    2,
  )}\n`,
);
console.log('Wrote deployments/testnet-evidence.json');
