/** The test dollar, like every Stellar asset, counts in units of one ten-millionth. */
const UNIT = 10_000_000n;

export function dollars(amount: bigint): string {
  const whole = amount / UNIT;
  const cents = (amount % UNIT) / 100_000n;
  return `$${whole.toLocaleString('en-US')}.${String(cents).padStart(2, '0')}`;
}

/** "2,000" or "1500.50" to units. Null if it is not a positive amount with at most two decimals. */
export function parseDollars(text: string): bigint | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim().replace(/[$,\s]/g, ''));
  if (!match) return null;
  const cents = BigInt((match[2] ?? '').padEnd(2, '0'));
  const units = BigInt(match[1]!) * UNIT + cents * 100_000n;
  return units > 0n ? units : null;
}
