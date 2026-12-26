// The contract's rules, repeated here only to decide what to show. The contract has the last word.

/** In the order of the contract's `Status` numbers. */
export const STATUSES = [
  'offered',
  'accepted',
  'disputed',
  'withdrawn',
  'claimed',
  'started',
  'settled',
  'cancelled',
  'declined',
  'expired',
  'backedOut',
  'lapsed',
] as const;

export type Status = (typeof STATUSES)[number];
export type Role = 'employer' | 'candidate';

export interface Offer {
  id: number;
  employer: string;
  candidate: string;
  letterHash: string;
  fee: bigint;
  /** Unix seconds, like every time here. */
  start: number;
  acceptBy: number;
  status: Status;
  employerConfirmed: boolean;
  candidateConfirmed: boolean;
  startRequest: { by: string; start: number } | null;
  splitRequest: { by: string; toCandidate: bigint } | null;
  paidToCandidate: bigint;
}

export interface Terms {
  token: string;
  week: number;
  locked: bigint;
  count: number;
}

export const CLAIM_WEEKS = 12;

/** A button shown close to a deadline could land after it, so it goes away this long before. */
export const MARGIN = 8;

export function isOpen(status: Status): boolean {
  return status === 'offered' || status === 'accepted' || status === 'disputed';
}

export type Action =
  | 'accept'
  | 'decline'
  | 'cancel'
  | 'expire'
  | 'withdraw'
  | 'backOut'
  | 'confirmStart'
  | 'reportNoShow'
  | 'denyStart'
  | 'claim'
  | 'close'
  | 'proposeStart'
  | 'proposeSplit';

export interface Times {
  claimOpens: number;
  /** When the candidate can no longer deny the employer's "they started". */
  denyEnds: number;
  /** When an unused claim lapses. */
  lapses: number;
}

export function times(offer: Offer, week: number): Times {
  const claimOpens = offer.start + week;
  return { claimOpens, denyEnds: claimOpens + week, lapses: claimOpens + CLAIM_WEEKS * week };
}

/** When anyone may close this accepted offer and return the fee to the employer. */
export function closeFrom(offer: Offer, week: number): number {
  const t = times(offer, week);
  if (offer.candidateConfirmed) return t.claimOpens;
  if (offer.employerConfirmed) return t.denyEnds;
  return t.lapses;
}

/** What this person can do now. `now` is the latest ledger's time. */
export function actionsFor(role: Role, offer: Offer, week: number, now: number): Action[] {
  const t = times(offer, week);
  const before = (deadline: number) => now < deadline - MARGIN;
  const actions: Action[] = [];

  if (offer.status === 'offered') {
    if (role === 'employer') actions.push('cancel');
    else {
      if (before(offer.acceptBy)) actions.push('accept');
      actions.push('decline');
    }
    if (now >= offer.acceptBy) actions.push('expire');
    return actions;
  }
  if (offer.status !== 'accepted' && offer.status !== 'disputed') return actions;

  const started = now >= offer.start;
  const confirmed = role === 'employer' ? offer.employerConfirmed : offer.candidateConfirmed;
  const canConfirm = role === 'candidate' || offer.candidateConfirmed || before(t.claimOpens);
  if (started && !confirmed && canConfirm) actions.push('confirmStart');

  if (role === 'employer') {
    if (offer.status === 'accepted' && started && before(t.claimOpens))
      actions.push('reportNoShow');
    actions.push('withdraw');
  } else {
    const silent = !offer.employerConfirmed && !offer.candidateConfirmed;
    if (offer.status === 'accepted' && silent && now >= t.claimOpens) actions.push('claim');
    const toDeny = offer.employerConfirmed && !offer.candidateConfirmed;
    if (offer.status === 'accepted' && toDeny && before(t.denyEnds)) actions.push('denyStart');
    actions.push('backOut');
  }
  if (offer.status === 'accepted' && now >= closeFrom(offer, week)) actions.push('close');
  if (offer.status === 'disputed') actions.push('proposeSplit');
  actions.push('proposeStart');
  return actions;
}

export interface Headline {
  title: string;
  detail: string;
  tone: 'waiting' | 'locked' | 'paid' | 'returned' | 'disputed';
}

/** The big line of an offer's card. `money` is the formatted fee. */
export function headline(offer: Offer, money: string, paid: string): Headline {
  const h = (tone: Headline['tone'], title: string, detail: string) => ({ tone, title, detail });
  switch (offer.status) {
    case 'offered':
      return h(
        'waiting',
        `${money} is waiting for you to accept`,
        'Until the offer is accepted, the employer can still cancel it and take the money back.',
      );
    case 'accepted':
      return h(
        'locked',
        `${money} locked if withdrawn`,
        'If the employer withdraws this offer, the candidate is paid in the same transaction.',
      );
    case 'disputed':
      return h(
        'disputed',
        `${money} held: the two sides disagree`,
        'One says the job started and the other says it did not. The contract cannot tell who is right.',
      );
    case 'withdrawn':
      return h('paid', 'Withdrawn: the candidate was paid', `${paid} went to the candidate.`);
    case 'claimed':
      return h(
        'paid',
        'Claimed: the candidate was paid',
        `The employer said nothing for a week past the start date. ${paid} went to the candidate.`,
      );
    case 'started':
      return h('returned', 'The job started', `${money} went back to the employer.`);
    case 'settled':
      return h(
        'paid',
        'Settled by agreement',
        `${paid} went to the candidate and the rest to the employer.`,
      );
    case 'cancelled':
      return h('returned', 'Cancelled before acceptance', `${money} went back to the employer.`);
    case 'declined':
      return h('returned', 'Declined by the candidate', `${money} went back to the employer.`);
    case 'expired':
      return h('returned', 'Never accepted', `${money} went back to the employer.`);
    case 'backedOut':
      return h('returned', 'The candidate pulled out', `${money} went back to the employer.`);
    case 'lapsed':
      return h('returned', 'The claim lapsed unused', `${money} went back to the employer.`);
  }
}
