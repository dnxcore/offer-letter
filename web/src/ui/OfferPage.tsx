import { useEffect, useRef, useState } from 'react';
import { ledgerTime } from '../chain/client.ts';
import {
  balanceOf,
  codeHash,
  readActivity,
  readOffer,
  readTerms,
  tokenName,
} from '../chain/offers.ts';
import { DEPLOYMENT, REAL_WEEK } from '../deployment.ts';
import { useClock, usePolled } from '../hooks.ts';
import { dollars } from '../model/money.ts';
import { headline, isOpen, times, type Offer, type Role } from '../model/offer.ts';
import { span, until, when } from '../model/time.ts';
import { trust } from '../model/trust.ts';
import type { Person } from '../session.ts';
import { Actions } from './Actions.tsx';
import { ClockNotice, Copy, Ref, short } from './bits.tsx';
import { Identity } from './Identity.tsx';
import { LetterCheck } from './LetterCheck.tsx';

interface Props {
  contract: string;
  id: number;
  people: Record<Role, Person | null>;
  onPerson: (role: Role, person: Person | null) => void;
}

async function load(contract: string, id: number) {
  const [offer, terms, code, now] = await Promise.all([
    readOffer(contract, id),
    readTerms(contract),
    codeHash(contract),
    ledgerTime(),
  ]);
  const [held, candidate, name] = await Promise.all([
    balanceOf(terms.token, contract),
    balanceOf(terms.token, offer.candidate),
    tokenName(terms.token),
  ]);
  return { offer, terms, code, now, readAt: Date.now() / 1000, held, candidate, name };
}

export function OfferPage({ contract, id, people, onPerson }: Props) {
  const key = `${contract}:${id}`;
  const page = usePolled(() => load(contract, id), key, 5000);
  const activity = usePolled(() => readActivity(contract, id), key, 15_000);
  const [letterMatches, setLetterMatches] = useState(false);
  const clock = useClock();

  // When the offer changes hands, bring the card and the balance into view.
  const status = page.data?.offer.status;
  const before = useRef(status);
  useEffect(() => {
    if (before.current && status !== before.current) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    before.current = status;
  }, [status]);

  if (!page.data) {
    return page.error ? (
      <p className="note bad" role="alert">
        {page.error}
      </p>
    ) : (
      <p className="muted">
        <span className="spinner" /> Reading offer {id} from the network…
      </p>
    );
  }

  const { offer, terms, code, now, readAt, held, candidate, name } = page.data;
  /** The contract's clock, carried forward between reads. For countdowns only. */
  const soon = now + Math.max(0, clock - readAt);
  const line = headline(offer, dollars(offer.fee), dollars(offer.paidToCandidate));
  const trusted = trust(DEPLOYMENT, code, terms.token);
  const roles = (['employer', 'candidate'] as const).filter(
    (role) => trusted.signable && people[role]?.signer.publicKey === offer[role],
  );
  // The history is slower to read than the offer, so an action does not wait for it.
  const reload = async () => {
    void activity.reload();
    await page.reload();
  };

  return (
    <>
      <ClockNotice week={terms.week} />
      {!trusted.signable && (
        <p className="note bad" role="alert">
          <strong>Do not rely on this offer.</strong>{' '}
          {trusted.code
            ? 'This contract holds a token this app does not know.'
            : 'This contract does not run the Offer Letter code, so what it reports may be false.'}{' '}
          Signing is turned off here.
        </p>
      )}

      <section className={`hero ${line.tone}`}>
        <div>
          <p className="kicker">
            Offer {offer.id} · <Starts offer={offer} now={soon} />
          </p>
          <h2 data-testid="headline">{line.title}</h2>
          <p>{line.detail}</p>
          <p className="countdown" data-testid="next">
            {next(offer, terms.week, soon)}
          </p>
        </div>
        <div className="balance-box">
          <span>Candidate’s balance</span>
          <strong key={String(candidate)} data-testid="candidate-balance">
            {dollars(candidate)}
          </strong>
          <Ref kind="account" id={offer.candidate} />
        </div>
      </section>

      <section className="card">
        <h2>Is the money really there?</h2>
        <p className="muted">
          Read from the network just now, not from anything the employer wrote.
        </p>
        <ul className="checks" data-testid="money-checks">
          <Check ok={trusted.code}>
            The contract <Ref kind="contract" id={contract} />{' '}
            {trusted.code ? 'runs the Offer Letter code' : 'runs different code'}{' '}
            <span className="muted">(wasm {code.slice(0, 12)}…)</span>
          </Check>
          <Check ok={trusted.token}>
            It holds <Ref kind="contract" id={terms.token} label={name.split(':')[0]!} />
            {trusted.token
              ? ', the testnet test dollar. It is worth nothing.'
              : ', an unknown token.'}
          </Check>
          <Check ok={held >= terms.locked}>
            The contract holds <strong>{dollars(held)}</strong>, and all its open offers add up to{' '}
            {dollars(terms.locked)}.
          </Check>
          {isOpen(offer.status) ? (
            <Check ok={held >= offer.fee && terms.locked >= offer.fee}>
              This offer’s <strong>{dollars(offer.fee)}</strong> is part of that. Only the rules
              below can move it.
            </Check>
          ) : (
            <Check ok>This offer is closed: its {dollars(offer.fee)} has left the contract.</Check>
          )}
          <Check ok={terms.week === REAL_WEEK}>
            A week on this contract lasts {span(terms.week)}.
          </Check>
        </ul>
        <details>
          <summary>The rules this money follows</summary>
          <ul>
            <li>
              Employer withdraws an accepted offer: the candidate is paid in that transaction.
            </li>
            <li>Both confirm the start: the fee goes back to the employer.</li>
            <li>
              Employer says nothing for {span(terms.week)} past the start date: the candidate may
              claim it.
            </li>
            <li>Candidate backs out: the fee goes back to the employer.</li>
            <li>
              If they disagree about whether the job started, the money is locked until one gives
              way or both agree a split.{' '}
              <strong>The contract cannot tell who is telling the truth.</strong> An employer can
              report a false no-show, and you would not be paid unless they agree.
            </li>
            <li>Before acceptance, the employer can cancel and take the money back.</li>
          </ul>
        </details>
      </section>

      <LetterCheck posted={offer.letterHash} onResult={setLetterMatches} />

      {roles.map((role) => (
        <Actions
          key={`${role}:${key}`}
          role={role}
          person={people[role]!}
          contract={contract}
          offer={offer}
          week={terms.week}
          now={now}
          letterMatches={letterMatches}
          onDone={reload}
        />
      ))}
      {trusted.signable && roles.length === 0 && (
        <>
          <p className="note">
            This offer is from {short(offer.employer)} to {short(offer.candidate)}. Neither account
            is in this browser, so you can look but not act.
          </p>
          {!people.candidate && (
            <Identity role="candidate" person={null} onChange={(p) => onPerson('candidate', p)} />
          )}
        </>
      )}

      <section className="card">
        <h2>Terms on chain</h2>
        <dl>
          <dt>Break fee</dt>
          <dd>{dollars(offer.fee)}</dd>
          <dt>Start date</dt>
          <dd>{when(offer.start)}</dd>
          <dt>Accept by</dt>
          <dd>{when(offer.acceptBy)}</dd>
          <dt>Employer</dt>
          <dd>
            <Ref kind="account" id={offer.employer} label={offer.employer} />
          </dd>
          <dt>Candidate</dt>
          <dd>
            <Ref kind="account" id={offer.candidate} label={offer.candidate} />
          </dd>
        </dl>
        <Copy text={location.href} label="Copy the link to this page" />
      </section>

      <section className="card">
        <h2>What has happened</h2>
        {activity.error && <p className="muted">The event history could not be read just now.</p>}
        {!activity.data && !activity.error && <p className="muted">Looking…</p>}
        {activity.data?.length === 0 && (
          <p className="muted">
            Nothing in the last week of events. The full history is on the contract’s explorer page.
          </p>
        )}
        <ul className="activity" data-testid="activity">
          {activity.data?.map((event, index) => (
            <li key={`${event.hash}:${index}`}>
              <span>{ACTION_NAMES[event.action] ?? event.action}</span>
              <span className="muted">{when(Date.parse(event.at) / 1000)}</span>
              <Ref kind="tx" id={event.hash} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

const ACTION_NAMES: Record<string, string> = {
  post: 'Posted and the fee locked',
  accept: 'Candidate accepted',
  decline: 'Candidate declined',
  cancel: 'Employer cancelled',
  expire: 'Expired unaccepted',
  withdraw: 'Employer withdrew; candidate paid',
  back_out: 'Candidate backed out',
  confirm_start: 'Start confirmed',
  report_no_show: 'Employer reported a no-show',
  deny_start: 'Candidate denied the start',
  claim: 'Candidate claimed',
  close: 'Closed; fee returned',
  propose_start: 'New start date asked or agreed',
  propose_split: 'Split proposed or agreed',
};

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={ok ? 'ok' : 'warn'}>
      <span aria-label={ok ? 'checked' : 'warning'}>{ok ? '✓' : '!'}</span>
      <span>{children}</span>
    </li>
  );
}

function Starts({ offer, now }: { offer: Offer; now: number }) {
  const date = new Date(offer.start * 1000);
  const away = offer.start - now;
  const day = date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (away <= 0)
    return (
      <>
        Start date was {day}, {time}
      </>
    );
  return (
    <>
      Starts {day}
      {away < 86_400 ? `, ${time}` : ''}
    </>
  );
}

/** The next thing that time alone will do to this offer. */
function next(offer: Offer, week: number, now: number): string {
  const t = times(offer, week);
  const left = (at: number) => until(at - now);
  if (offer.status === 'offered') {
    return now < offer.acceptBy
      ? `${left(offer.acceptBy)} left to accept.`
      : 'The time to accept has passed. The fee can be sent back.';
  }
  if (offer.status !== 'accepted') return '';
  if (now < offer.start) return `${left(offer.start)} until the start date.`;
  if (offer.candidateConfirmed) {
    return now < t.claimOpens
      ? `The candidate confirmed. In ${left(t.claimOpens)} the fee can go back even if the employer stays silent.`
      : 'The candidate confirmed. The fee can go back to the employer.';
  }
  if (offer.employerConfirmed) {
    return now < t.denyEnds
      ? `The employer says the job started. The candidate has ${left(t.denyEnds)} to deny it.`
      : 'The employer says the job started and was not denied. The fee can go back.';
  }
  return now < t.claimOpens
    ? `If the employer stays silent, the candidate can claim in ${left(t.claimOpens)}.`
    : `The employer stayed silent. The candidate can claim now.`;
}
