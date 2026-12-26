import { Networks } from '@stellar/stellar-sdk';

/** Testnet only. */
export const NETWORK = {
  passphrase: Networks.TESTNET,
  rpcUrl: 'https://soroban-testnet.stellar.org',
  friendbotUrl: 'https://friendbot.stellar.org',
  explorerUrl: 'https://stellar.expert/explorer/testnet',
} as const;

export function explorer(kind: 'contract' | 'tx' | 'account', id: string): string {
  return `${NETWORK.explorerUrl}/${kind}/${id}`;
}
