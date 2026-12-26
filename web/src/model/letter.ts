// The offer letter stays with the two people. Only its SHA-256 goes on chain.
import { hex } from '../chain/bytes.ts';

/**
 * Pasted or typed text, made the same whatever the editor did with line endings and trailing
 * blank lines: Unix newlines, nothing but one newline at the end. Files are not touched: they are
 * hashed byte for byte.
 */
export function normalise(text: string): string {
  return `${text.replace(/\r\n?/g, '\n').replace(/\s+$/, '')}\n`;
}

export async function hashBytes(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return hex(new Uint8Array(digest));
}

export function hashText(text: string): Promise<string> {
  return hashBytes(new TextEncoder().encode(normalise(text)));
}

/**
 * A random line for the foot of a letter. Without it, someone who knows the employer's template
 * could guess a letter's salary and name by hashing guesses until one matches.
 */
export function referenceLine(): string {
  return `Reference: ${hex(crypto.getRandomValues(new Uint8Array(16)))}`;
}

export function withReference(text: string): string {
  return /^Reference: [0-9a-f]{32}$/m.test(text)
    ? normalise(text)
    : normalise(`${text.replace(/\s+$/, '')}\n\n${referenceLine()}`);
}
