import {
  Account,
  BASE_FEE,
  Contract,
  Keypair,
  TransactionBuilder,
  rpc,
  scValToNative,
  type Transaction,
  type xdr,
} from '@stellar/stellar-sdk';
import { ChainError, explain } from './errors.ts';
import { NETWORK } from './network.ts';
import type { Signer } from './signer.ts';

export interface Sent {
  hash: string;
  /** The contract's return value, as plain JavaScript. */
  value: unknown;
}

const INCLUSION_FEE = String(Number(BASE_FEE) * 100);

export const server = new rpc.Server(NETWORK.rpcUrl);

function build(account: Account, operation: xdr.Operation): Transaction {
  return new TransactionBuilder(account, {
    fee: INCLUSION_FEE,
    networkPassphrase: NETWORK.passphrase,
  })
    .addOperation(operation)
    .setTimeout(90)
    .build();
}

/** Calls a function without sending a transaction. Nothing is signed or charged. */
export async function view(
  contractId: string,
  method: string,
  args: xdr.ScVal[] = [],
): Promise<unknown> {
  const nobody = new Account(Keypair.random().publicKey(), '0');
  const call = new Contract(contractId).call(method, ...args);
  const result = await server.simulateTransaction(build(nobody, call));
  if (rpc.Api.isSimulationError(result)) throw explain(result.error);
  return result.result ? scValToNative(result.result.retval) : undefined;
}

/**
 * Simulates, signs and sends one operation, then waits for it to be in a ledger.
 *
 * A transaction is prepared against the ledger as it was a few seconds earlier. If the offer
 * changes in between, it can fail on the network although the call is still right: when both sides
 * confirm a start at about the same moment, the second one now has to move the money, which its
 * first preparation did not allow for. A failed transaction applies nothing, so it is prepared once
 * more from the current ledger. If a deadline has passed by then, that preparation says so and
 * nothing is sent.
 */
export async function send(signer: Signer, operation: xdr.Operation): Promise<Sent> {
  for (let attempt = 1; ; attempt++) {
    const account = await server.getAccount(signer.publicKey);
    let prepared: Transaction;
    try {
      prepared = await server.prepareTransaction(build(account, operation));
    } catch (error) {
      throw explain(error instanceof Error ? error.message : String(error));
    }
    const signed = await signer.sign(prepared, NETWORK.passphrase);
    const sent = await server.sendTransaction(signed);
    if (sent.status === 'ERROR' || sent.status === 'TRY_AGAIN_LATER') {
      if (attempt < 3) {
        await sleep(3000);
        continue;
      }
      throw new ChainError(`The network did not accept the transaction (${sent.status}).`);
    }
    const done = await server.pollTransaction(sent.hash, {
      attempts: 60,
      sleepStrategy: () => 1000,
    });
    if (done.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return {
        hash: sent.hash,
        value: done.returnValue ? scValToNative(done.returnValue) : undefined,
      };
    }
    if (done.status === rpc.Api.GetTransactionStatus.NOT_FOUND) {
      throw new ChainError(`Still waiting for transaction ${sent.hash}. Reload before retrying.`);
    }
    if (attempt >= 2) {
      throw new ChainError(`Transaction ${sent.hash} failed on the network, so nothing moved.`);
    }
  }
}

/** The time of the latest ledger, in Unix seconds. The contract's clock, not this computer's. */
export async function ledgerTime(): Promise<number> {
  return Number((await server.getLatestLedger()).closeTime);
}

/** Creates and funds a test account. */
export async function fund(publicKey: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${NETWORK.friendbotUrl}?addr=${publicKey}`);
      if (response.ok) break;
      // Friendbot answers 400 for an account that already has its money.
      if (await exists(publicKey)) return;
      throw new Error(`Friendbot answered ${response.status}`);
    } catch (error) {
      if (attempt >= 4) throw new ChainError(`Could not fund a test account. ${String(error)}`);
      await sleep(2000 * attempt);
    }
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    if (await exists(publicKey)) return;
    await sleep(1000);
  }
  throw new ChainError('The new test account did not appear on the network.');
}

export async function exists(publicKey: string): Promise<boolean> {
  try {
    await server.getAccount(publicKey);
    return true;
  } catch {
    return false;
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
