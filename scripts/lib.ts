import {
  Keypair,
  Operation,
  TransactionBuilder,
  SorobanDataBuilder,
  xdr,
} from '@stellar/stellar-sdk';
import { fund, send, server } from '../web/src/chain/client.ts';
import { NETWORK } from '../web/src/chain/network.ts';
import { keySigner, type Signer } from '../web/src/chain/signer.ts';
import { hex } from '../web/src/chain/bytes.ts';

/** About 170 days of five-second ledgers. Testnet allows 180. */
export const EXTEND_TO = 170 * 17_280;

export async function newAccount(): Promise<Signer> {
  const pair = Keypair.random();
  await fund(pair.publicKey());
  return keySigner(pair.secret());
}

/** Uploads code and returns its hash in hex. */
export async function upload(signer: Signer, wasm: Uint8Array): Promise<string> {
  const sent = await send(signer, Operation.uploadContractWasm({ wasm: wasm as Buffer }));
  return hex(sent.value as Uint8Array);
}

/** Keeps ledger entries alive: contract instances and code. */
export async function extendTtl(signer: Signer, keys: xdr.LedgerKey[]): Promise<void> {
  const account = await server.getAccount(signer.publicKey);
  const transaction = new TransactionBuilder(account, {
    fee: '1000000',
    networkPassphrase: NETWORK.passphrase,
  })
    .addOperation(Operation.extendFootprintTtl({ extendTo: EXTEND_TO }))
    .setSorobanData(new SorobanDataBuilder().setReadOnly(keys).build())
    .setTimeout(90)
    .build();
  const prepared = await server.prepareTransaction(transaction);
  const sent = await server.sendTransaction(await signer.sign(prepared, NETWORK.passphrase));
  const done = await server.pollTransaction(sent.hash, { attempts: 60 });
  if (done.status !== 'SUCCESS') throw new Error(`Could not extend lifetimes: ${done.status}`);
}
