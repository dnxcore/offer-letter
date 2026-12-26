// The testnet contracts written by `npm run deploy`.
import record from '../../deployments/testnet.json' with { type: 'json' };

export interface Deployment {
  deployedAt: string;
  token: { code: string; issuer: string; contract: string };
  faucet: string;
  /** Hex hash of the offer contract's code. */
  offerWasm: string;
  faucetWasm: string;
  /** `real` counts a week as seven days. `demo` counts it as one minute. */
  contracts: { real: string; demo: string };
}

export const DEPLOYMENT: Deployment = record;

export const REAL_WEEK = 7 * 24 * 60 * 60;
export const DEMO_WEEK = 60;
