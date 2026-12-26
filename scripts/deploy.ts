// Puts Offer Letter on testnet: the test dollar, its faucet and two offer contracts that differ
// only in the length of a week.
//
//   stellar contract build
//   npm run deploy
//
// Every account is made for this run and funded by friendbot. No key is kept.
import { readFileSync, writeFileSync } from 'node:fs';
import { Address, Asset, Contract, Operation, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { send, server } from '../web/src/chain/client.ts';
import { NETWORK } from '../web/src/chain/network.ts';
import { unhex } from '../web/src/chain/bytes.ts';
import { extendTtl, newAccount, upload } from './lib.ts';

const REAL_WEEK = 7 * 24 * 60 * 60;
const DEMO_WEEK = 60;

const wasm = (name: string) => readFileSync(`target/wasm32v1-none/release/${name}.wasm`);

console.log('Deploying to testnet');
const deployer = await newAccount();
const offerWasm = await upload(deployer, wasm('offer'));
const faucetWasm = await upload(deployer, wasm('faucet'));
console.log('  code uploaded');

async function create(hash: string, args: xdr.ScVal[]): Promise<string> {
  const sent = await send(
    deployer,
    Operation.createCustomContract({
      address: new Address(deployer.publicKey),
      wasmHash: unhex(hash) as Buffer,
      constructorArgs: args,
    }),
  );
  return sent.value as string;
}

// TESTUSD: a classic test asset, its asset contract, and a faucet that is that contract's admin.
const asset = new Asset('TESTUSD', deployer.publicKey);
await send(deployer, Operation.createStellarAssetContract({ asset }));
const token = asset.contractId(NETWORK.passphrase);
const faucet = await create(faucetWasm, [new Address(token).toScVal()]);
await send(deployer, new Contract(token).call('set_admin', new Address(faucet).toScVal()));
console.log(`  test dollar ${token}\n  faucet ${faucet}`);

const offers = (week: number) =>
  create(offerWasm, [new Address(token).toScVal(), nativeToScVal(week, { type: 'u64' })]);
const real = await offers(REAL_WEEK);
const demo = await offers(DEMO_WEEK);
console.log(`  offer contract, real week ${real}\n  offer contract, demo clock ${demo}`);

const codeKey = (hash: string) =>
  xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: unhex(hash) as Buffer }));
await extendTtl(deployer, [
  codeKey(offerWasm),
  codeKey(faucetWasm),
  ...[token, faucet, real, demo].map((id) => new Contract(id).getFootprint()),
]);
const latest = (await server.getLatestLedger()).sequence;
console.log(`  lifetimes extended to about 170 days past ledger ${latest}`);

const deployment = {
  deployedAt: new Date().toISOString(),
  token: { code: asset.code, issuer: deployer.publicKey, contract: token },
  faucet,
  offerWasm,
  faucetWasm,
  contracts: { real, demo },
};
writeFileSync('deployments/testnet.json', `${JSON.stringify(deployment, null, 2)}\n`);
console.log('Wrote deployments/testnet.json. Now run: npm run evidence');
