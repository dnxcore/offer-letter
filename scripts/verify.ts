// Checks everything the README claims is on testnet. Needs no key.
//
//   npm run verify
import { readFileSync } from 'node:fs';
import * as chain from '../web/src/chain/offers.ts';
import { DEMO_WEEK, DEPLOYMENT, REAL_WEEK } from '../web/src/deployment.ts';
import { dollars } from '../web/src/model/money.ts';
import { isOpen } from '../web/src/model/offer.ts';
import type { Run } from './evidence.ts';

const evidence = JSON.parse(readFileSync('deployments/testnet-evidence.json', 'utf8')) as {
  runs: Run[];
};
let failed = 0;

function check(ok: boolean, what: string): void {
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${what}`);
  if (!ok) failed++;
}

for (const [name, contract, week] of [
  ['Real week', DEPLOYMENT.contracts.real, REAL_WEEK],
  ['Demo clock', DEPLOYMENT.contracts.demo, DEMO_WEEK],
] as const) {
  console.log(`${name} contract ${contract}`);
  check((await chain.codeHash(contract)) === DEPLOYMENT.offerWasm, 'runs the recorded code');
  const terms = await chain.readTerms(contract);
  check(terms.token === DEPLOYMENT.token.contract, 'holds the test dollar');
  check(terms.week === week, `a week is ${week} seconds`);
  const held = await chain.balanceOf(terms.token, contract);
  const open = (await chain.readAllOffers(contract))
    .filter((offer) => isOpen(offer.status))
    .reduce((sum, offer) => sum + offer.fee, 0n);
  check(terms.locked === open, `locked total ${dollars(terms.locked)} equals the open offers`);
  check(held >= terms.locked, `holds ${dollars(held)}, at least what is locked`);
}

console.log(`Test dollar faucet ${DEPLOYMENT.faucet}`);
check(
  (await chain.codeHash(DEPLOYMENT.faucet)) === DEPLOYMENT.faucetWasm,
  'runs the recorded code',
);

for (const run of evidence.runs) {
  console.log(run.title);
  const offer = await chain.readOffer(run.contract, run.offer);
  check(offer.status === run.status, `offer ${run.offer} is ${offer.status}`);
  check(
    String(offer.paidToCandidate) === run.paidToCandidate,
    `candidate was paid ${dollars(offer.paidToCandidate)}`,
  );
  for (const { step, hash } of run.transactions) {
    // Horizon keeps every testnet transaction until the network is reset.
    const found = await fetch(`https://horizon-testnet.stellar.org/transactions/${hash}`);
    const body = found.ok ? ((await found.json()) as { successful: boolean }) : null;
    check(body?.successful === true, `${step} (${hash.slice(0, 8)})`);
  }
}

console.log(failed === 0 ? '\nEverything checks out.' : `\n${failed} check(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
