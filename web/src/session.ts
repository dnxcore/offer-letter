// What this browser remembers. Test keys and letters stay in local storage; nothing is uploaded.
import { Keypair } from '@stellar/stellar-sdk';
import { fund } from './chain/client.ts';
import { keySigner, type Signer } from './chain/signer.ts';
import type { Role } from './model/offer.ts';
import { freighterSigner } from './wallet.ts';

export interface Person {
  role: Role;
  signer: Signer;
  kind: 'test key' | 'Freighter';
}

const key = (role: Role) => `offer-letter:${role}`;

/** Stored as a secret key for test accounts, or as `freighter:G...`. */
export function restore(role: Role): Person | null {
  const saved = localStorage.getItem(key(role));
  if (!saved) return null;
  try {
    return saved.startsWith('freighter:')
      ? { role, signer: freighterSigner(saved.slice('freighter:'.length)), kind: 'Freighter' }
      : { role, signer: keySigner(saved), kind: 'test key' };
  } catch {
    localStorage.removeItem(key(role));
    return null;
  }
}

/** A new testnet account for this role, funded by friendbot. */
export async function createTestAccount(role: Role): Promise<Person> {
  const pair = Keypair.random();
  await fund(pair.publicKey());
  localStorage.setItem(key(role), pair.secret());
  return { role, signer: keySigner(pair.secret()), kind: 'test key' };
}

export function rememberFreighter(role: Role, address: string): Person {
  localStorage.setItem(key(role), `freighter:${address}`);
  return { role, signer: freighterSigner(address), kind: 'Freighter' };
}

export function forget(role: Role): void {
  localStorage.removeItem(key(role));
}

/** Letters written in this browser, by hash, so their author can download them again. */
export function saveLetter(hash: string, text: string): void {
  localStorage.setItem(`offer-letter:letter:${hash}`, text);
}

export function savedLetter(hash: string): string | null {
  return localStorage.getItem(`offer-letter:letter:${hash}`);
}
