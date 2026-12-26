import { describe, expect, it } from 'vitest';
import { actionsFor, closeFrom, headline, MARGIN, times, type Offer } from './offer.ts';

const WEEK = 7 * 86_400;
const START = 2_000_000;

function offer(changes: Partial<Offer> = {}): Offer {
  return {
    id: 1,
    employer: 'E',
    candidate: 'C',
    letterHash: '00',
    fee: 20_000_000_000n,
    start: START,
    acceptBy: START - 1000,
    status: 'accepted',
    employerConfirmed: false,
    candidateConfirmed: false,
    startRequest: null,
    splitRequest: null,
    paidToCandidate: 0n,
    ...changes,
  };
}

describe('before acceptance', () => {
  const open = offer({ status: 'offered' });

  it('lets the candidate accept or decline and the employer cancel', () => {
    expect(actionsFor('candidate', open, WEEK, 0)).toEqual(['accept', 'decline']);
    expect(actionsFor('employer', open, WEEK, 0)).toEqual(['cancel']);
  });

  it('hides accept just before the deadline and offers expiry from it', () => {
    expect(actionsFor('candidate', open, WEEK, open.acceptBy - MARGIN)).toEqual(['decline']);
    expect(actionsFor('employer', open, WEEK, open.acceptBy)).toEqual(['cancel', 'expire']);
  });
});

describe('an accepted offer', () => {
  it('before the start date offers withdraw, back out and a new date, nothing else', () => {
    expect(actionsFor('employer', offer(), WEEK, START - 1)).toEqual(['withdraw', 'proposeStart']);
    expect(actionsFor('candidate', offer(), WEEK, START - 1)).toEqual(['backOut', 'proposeStart']);
  });

  it('in the first week lets both confirm and the employer report a no-show', () => {
    expect(actionsFor('employer', offer(), WEEK, START)).toContain('reportNoShow');
    expect(actionsFor('employer', offer(), WEEK, START)).toContain('confirmStart');
    expect(actionsFor('candidate', offer(), WEEK, START)).toContain('confirmStart');
    expect(actionsFor('candidate', offer(), WEEK, START)).not.toContain('claim');
  });

  it('opens the claim after exactly a week of employer silence', () => {
    const opens = times(offer(), WEEK).claimOpens;
    expect(opens).toBe(START + WEEK);
    expect(actionsFor('candidate', offer(), WEEK, opens - 1)).not.toContain('claim');
    expect(actionsFor('candidate', offer(), WEEK, opens)).toContain('claim');
    expect(actionsFor('employer', offer(), WEEK, opens)).not.toContain('confirmStart');
    expect(actionsFor('employer', offer(), WEEK, opens)).not.toContain('reportNoShow');
  });

  it('never offers a claim once either side has confirmed', () => {
    for (const change of [{ employerConfirmed: true }, { candidateConfirmed: true }]) {
      expect(actionsFor('candidate', offer(change), WEEK, START + 3 * WEEK)).not.toContain('claim');
    }
  });

  it('lets the candidate deny an employer’s confirmation for two weeks', () => {
    const said = offer({ employerConfirmed: true });
    expect(actionsFor('candidate', said, WEEK, START + 2 * WEEK - MARGIN - 1)).toContain(
      'denyStart',
    );
    expect(actionsFor('candidate', said, WEEK, START + 2 * WEEK)).not.toContain('denyStart');
    expect(closeFrom(said, WEEK)).toBe(START + 2 * WEEK);
  });

  it('closes after a week for a confirming candidate and after thirteen for silence', () => {
    expect(closeFrom(offer({ candidateConfirmed: true }), WEEK)).toBe(START + WEEK);
    expect(closeFrom(offer(), WEEK)).toBe(START + 13 * WEEK);
    expect(actionsFor('employer', offer(), WEEK, START + 13 * WEEK)).toContain('close');
  });
});

describe('a dispute', () => {
  const disputed = offer({ status: 'disputed' });

  it('leaves only giving way, agreeing and confirming', () => {
    const late = START + 30 * WEEK;
    expect(actionsFor('candidate', disputed, WEEK, late)).toEqual([
      'confirmStart',
      'backOut',
      'proposeSplit',
      'proposeStart',
    ]);
    expect(actionsFor('employer', disputed, WEEK, late)).toEqual([
      'withdraw',
      'proposeSplit',
      'proposeStart',
    ]);
  });
});

describe('a closed offer', () => {
  it('has no actions and says where the money went', () => {
    const paid = offer({ status: 'withdrawn' });
    expect(actionsFor('employer', paid, WEEK, START)).toEqual([]);
    expect(headline(paid, '$2,000.00', '$2,000.00')).toMatchObject({
      tone: 'paid',
      title: 'Withdrawn: the candidate was paid',
    });
  });
});
