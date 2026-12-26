// Every call to the offer contract, and everything the pages read from it.
import { Address, Contract, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk';
import { STATUSES, type Offer, type Terms } from '../model/offer.ts';
import { hex, unhex } from './bytes.ts';
import { send, server, view, type Sent } from './client.ts';
import type { Signer } from './signer.ts';

interface RawOffer {
  id: number;
  employer: string;
  candidate: string;
  letter_hash: Uint8Array;
  fee: bigint;
  start: bigint;
  accept_by: bigint;
  status: number;
  employer_confirmed: boolean;
  candidate_confirmed: boolean;
  start_asked_by: string | null;
  start_asked: bigint;
  split_asked_by: string | null;
  split_asked: bigint;
  paid_to_candidate: bigint;
}

interface RawTerms {
  token: string;
  week: bigint;
  locked: bigint;
  count: number;
}

const address = (value: string) => new Address(value).toScVal();
const u32 = (value: number) => nativeToScVal(value, { type: 'u32' });
const u64 = (value: number) => nativeToScVal(value, { type: 'u64' });
const i128 = (value: bigint) => nativeToScVal(value, { type: 'i128' });

function bytes32(value: string) {
  const bytes = unhex(value);
  if (bytes.length !== 32) throw new Error('A letter hash is 32 bytes.');
  return nativeToScVal(bytes);
}

function decode(raw: RawOffer): Offer {
  const status = STATUSES[raw.status];
  if (!status) throw new Error(`Unknown offer status ${raw.status}`);
  return {
    id: raw.id,
    employer: raw.employer,
    candidate: raw.candidate,
    letterHash: hex(raw.letter_hash),
    fee: raw.fee,
    start: Number(raw.start),
    acceptBy: Number(raw.accept_by),
    status,
    employerConfirmed: raw.employer_confirmed,
    candidateConfirmed: raw.candidate_confirmed,
    startRequest: raw.start_asked_by
      ? { by: raw.start_asked_by, start: Number(raw.start_asked) }
      : null,
    splitRequest: raw.split_asked_by
      ? { by: raw.split_asked_by, toCandidate: raw.split_asked }
      : null,
    paidToCandidate: raw.paid_to_candidate,
  };
}

export async function readOffer(contract: string, id: number): Promise<Offer> {
  return decode((await view(contract, 'get', [u32(id)])) as RawOffer);
}

export async function readTerms(contract: string): Promise<Terms> {
  const raw = (await view(contract, 'terms')) as RawTerms;
  return { token: raw.token, week: Number(raw.week), locked: raw.locked, count: raw.count };
}

/** Every offer on a contract, newest first, a page at a time. */
export async function readAllOffers(contract: string): Promise<Offer[]> {
  const offers: Offer[] = [];
  const { count } = await readTerms(contract);
  for (let from = 1; from <= count; from += 40) {
    const page = (await view(contract, 'page', [u32(from), u32(40)])) as RawOffer[];
    offers.push(...page.map(decode));
  }
  return offers.reverse();
}

export async function balanceOf(token: string, holder: string): Promise<bigint> {
  try {
    return (await view(token, 'balance', [address(holder)])) as bigint;
  } catch {
    return 0n; // no trustline yet
  }
}

/** The token's own name, such as `TESTUSD:G...` for an asset contract. */
export async function tokenName(token: string): Promise<string> {
  return (await view(token, 'name')) as string;
}

/** The hash of the code a contract runs, read from its ledger entry. */
export async function codeHash(contract: string): Promise<string> {
  const instance = await server.getContractInstance(contract);
  if (instance.executable.type !== 'contractExecutableWasm') {
    throw new Error('This contract does not run its own fixed code.');
  }
  return hex(instance.executable.wasmHash.value);
}

export interface Activity {
  hash: string;
  action: string;
  at: string;
}

/** What has happened to one offer lately, from the contract's events. RPC keeps about a week. */
export async function readActivity(contract: string, id: number): Promise<Activity[]> {
  const latest = await server.getLatestLedger();
  const health = await server.getHealth();
  const found: Activity[] = [];
  const filters = [{ type: 'contract' as const, contractIds: [contract] }];
  let page = await server.getEvents({
    startLedger: Math.max(health.oldestLedger + 10, latest.sequence - 120_000),
    filters,
    limit: 100,
  });
  for (let requests = 0; requests < 30; requests++) {
    for (const event of page.events) {
      const [name, offer] = event.topic.map((topic) => scValToNative(topic) as unknown);
      if (offer !== id) continue;
      const action =
        name === 'posted' ? 'post' : (scValToNative(event.value) as { action: string }).action;
      found.push({ hash: event.txHash, action, at: event.ledgerClosedAt });
    }
    if (ledgerOfCursor(page.cursor) >= latest.sequence) break;
    page = await server.getEvents({ filters, cursor: page.cursor, limit: 100 });
  }
  return found.reverse();
}

/** An events cursor begins with the ledger sequence, shifted up 32 bits. */
function ledgerOfCursor(cursor: string): number {
  const toid = cursor.split('-')[0];
  return toid ? Number(BigInt(toid) >> 32n) : Number.MAX_SAFE_INTEGER;
}

function call(signer: Signer, contract: string, method: string, ...args: xdr.ScVal[]) {
  return send(signer, new Contract(contract).call(method, ...args));
}

export interface NewOffer {
  candidate: string;
  letterHash: string;
  fee: bigint;
  start: number;
  acceptBy: number;
}

export async function post(
  signer: Signer,
  contract: string,
  offer: NewOffer,
): Promise<Sent & { id: number }> {
  const sent = await call(
    signer,
    contract,
    'post',
    address(signer.publicKey),
    address(offer.candidate),
    bytes32(offer.letterHash),
    i128(offer.fee),
    u64(offer.start),
    u64(offer.acceptBy),
  );
  return { ...sent, id: sent.value as number };
}

export const accept = (s: Signer, c: string, offer: Offer) =>
  call(s, c, 'accept', u32(offer.id), bytes32(offer.letterHash), u64(offer.start));
export const decline = (s: Signer, c: string, id: number) => call(s, c, 'decline', u32(id));
export const cancel = (s: Signer, c: string, id: number) => call(s, c, 'cancel', u32(id));
export const expire = (s: Signer, c: string, id: number) => call(s, c, 'expire', u32(id));
export const withdraw = (s: Signer, c: string, id: number) => call(s, c, 'withdraw', u32(id));
export const backOut = (s: Signer, c: string, id: number) => call(s, c, 'back_out', u32(id));
export const confirmStart = (s: Signer, c: string, id: number) =>
  call(s, c, 'confirm_start', u32(id), address(s.publicKey));
export const reportNoShow = (s: Signer, c: string, id: number) =>
  call(s, c, 'report_no_show', u32(id));
export const denyStart = (s: Signer, c: string, id: number) => call(s, c, 'deny_start', u32(id));
export const claim = (s: Signer, c: string, id: number) => call(s, c, 'claim', u32(id));
export const close = (s: Signer, c: string, id: number) => call(s, c, 'close', u32(id));
export const proposeStart = (s: Signer, c: string, id: number, start: number) =>
  call(s, c, 'propose_start', u32(id), address(s.publicKey), u64(start));
export const proposeSplit = (s: Signer, c: string, id: number, toCandidate: bigint) =>
  call(s, c, 'propose_split', u32(id), address(s.publicKey), i128(toCandidate));

/** 5,000 test dollars and the trustline to hold them, with one signature. */
export const drip = (s: Signer, faucet: string) => call(s, faucet, 'drip', address(s.publicKey));
