// Whether a contract named in a link is safe to sign for.
//
// A signature covers everything the called contract does with it, including moving the signer's
// money. So a link to a look-alike contract, or to the real code holding a made-up token whose own
// functions ask for more, must not get a signature. Looking is harmless; signing is not.

export interface Known {
  offerWasm: string;
  token: { contract: string };
}

export interface Trust {
  /** The contract runs the recorded Offer Letter code. */
  code: boolean;
  /** It holds the recorded token. */
  token: boolean;
  /** Both, so this app will ask for signatures on it. */
  signable: boolean;
}

export function trust(known: Known, codeHash: string, token: string): Trust {
  const code = codeHash === known.offerWasm;
  const ours = token === known.token.contract;
  return { code, token: ours, signable: code && ours };
}
