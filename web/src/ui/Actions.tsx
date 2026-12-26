import { useState } from 'react';
import * as chain from '../chain/offers.ts';
import { useTask } from '../hooks.ts';
import { dollars, parseDollars } from '../model/money.ts';
import { actionsFor, closeFrom, times, type Offer, type Role } from '../model/offer.ts';
import { fromInput, span, toInput, when } from '../model/time.ts';
import type { Person } from '../session.ts';
import { Choice, Confirm, Status } from './bits.tsx';

interface Props {
  role: Role;
  person: Person;
  contract: string;
  offer: Offer;
  week: number;
  /** The latest ledger's time. */
  now: number;
  /** Whether the letter the reader checked here is the posted one. */
  letterMatches: boolean;
  onDone: () => Promise<void>;
}

/** Everything this person can do with this offer right now, each with what it means. */
export function Actions(props: Props) {
  const { role, person, contract, offer, week, now, letterMatches, onDone } = props;
  const task = useTask();
  const available = actionsFor(role, offer, week, now);
  const has = (action: (typeof available)[number]) => available.includes(action);

  const me = person.signer;
  const fee = dollars(offer.fee);
  const t = times(offer, week);
  const other = role === 'employer' ? 'candidate' : 'employer';
  const theirDate = offer.startRequest && offer.startRequest.by !== me.publicKey;
  const myDate = offer.startRequest?.by === me.publicKey;
  const theirSplit = offer.splitRequest && offer.splitRequest.by !== me.publicKey;
  const mySplit = offer.splitRequest?.by === me.publicKey;
  const [newStart, setNewStart] = useState(() => toInput(Math.max(offer.start, now) + week));
  const [split, setSplit] = useState('');

  function run(label: string, send: () => Promise<{ hash: string }>) {
    void task.run(label, async () => {
      const sent = await send();
      await onDone();
      return sent;
    });
  }
  const busy = !!task.busy;
  const splitAmount = split.trim() === '0' ? 0n : parseDollars(split);

  return (
    <section className="card actions" data-testid={`${role}-actions`}>
      <h2>{role === 'employer' ? 'As the employer' : 'As the candidate'}</h2>
      {available.length === 0 && (
        <p className="muted">This offer is closed. There is nothing left to do.</p>
      )}

      {has('accept') && (
        <Choice
          title="Accept the offer"
          action={
            <button
              type="button"
              className="primary"
              disabled={busy || !letterMatches}
              onClick={() => run('Accepting', () => chain.accept(me, contract, offer))}
            >
              Accept
            </button>
          }
        >
          {letterMatches
            ? `Do this before you resign. From then on the employer cannot take the ${fee} back by withdrawing.`
            : 'First check above that your letter matches. You sign for that exact letter and start date.'}
        </Choice>
      )}
      {has('decline') && (
        <Choice
          title="Decline"
          action={
            <Confirm
              label="Decline"
              sure="Yes, decline"
              disabled={busy}
              onConfirm={() => run('Declining', () => chain.decline(me, contract, offer.id))}
            />
          }
        >
          The {fee} goes back to the employer.
        </Choice>
      )}
      {has('cancel') && (
        <Choice
          title="Cancel the offer"
          action={
            <Confirm
              label="Cancel offer"
              sure={`Yes, cancel and take back ${fee}`}
              disabled={busy}
              onConfirm={() => run('Cancelling', () => chain.cancel(me, contract, offer.id))}
            />
          }
        >
          Possible only while nobody has accepted. You get the fee back.
        </Choice>
      )}
      {has('expire') && (
        <Choice
          title="Return the unaccepted fee"
          action={
            <button
              type="button"
              disabled={busy}
              onClick={() => run('Expiring', () => chain.expire(me, contract, offer.id))}
            >
              Expire the offer
            </button>
          }
        >
          Nobody accepted in time, so anyone can send the {fee} back to the employer.
        </Choice>
      )}

      {has('claim') && (
        <Choice
          title="Claim the break fee"
          action={
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => run('Claiming', () => chain.claim(me, contract, offer.id))}
            >
              Claim {fee}
            </button>
          }
        >
          A week has passed since the start date and the employer has said nothing. Claim only if
          the job did not start. If you never claim, the fee can go back to the employer after{' '}
          {when(t.lapses)}.
        </Choice>
      )}
      {has('confirmStart') && (
        <Choice
          title={role === 'employer' ? 'The candidate started' : 'I started the job'}
          action={
            <Confirm
              tone="plain"
              label="Confirm start"
              sure="Yes, the job started"
              disabled={busy}
              onConfirm={() => run('Confirming', () => chain.confirmStart(me, contract, offer.id))}
            />
          }
        >
          When both of you confirm, the {fee} goes back to the employer.
          {role === 'candidate' && ' Once you confirm, you can no longer claim the fee.'}
          {role === 'employer' && ` You have until ${when(t.claimOpens)}.`}
        </Choice>
      )}
      {has('denyStart') && (
        <Choice
          title="I did not start"
          action={
            <Confirm
              label="Deny the start"
              sure="Yes, I did not start"
              disabled={busy}
              onConfirm={() => run('Denying', () => chain.denyStart(me, contract, offer.id))}
            />
          }
        >
          The employer says you started. If that is false, say so before {when(t.denyEnds)}, or the
          fee goes back to them. Denying holds the money until one of you gives way or you agree a
          split. It does not pay you by itself.
        </Choice>
      )}
      {has('withdraw') && (
        <Choice
          title="Withdraw the offer"
          action={
            <Confirm
              label="Withdraw offer"
              sure={`Yes, withdraw and pay ${fee}`}
              disabled={busy}
              onConfirm={() => run('Withdrawing', () => chain.withdraw(me, contract, offer.id))}
            />
          }
        >
          The candidate is paid {fee} in the same transaction. This cannot be undone.
        </Choice>
      )}
      {has('reportNoShow') && (
        <Choice
          title="The candidate did not show up"
          action={
            <Confirm
              label="Report a no-show"
              sure="Yes, report it"
              disabled={busy}
              onConfirm={() => run('Reporting', () => chain.reportNoShow(me, contract, offer.id))}
            />
          }
        >
          This does not return your money. It holds the {fee} until you give way, they give way, or
          you both agree a split. Allowed until {when(t.claimOpens)}.
        </Choice>
      )}
      {has('backOut') && (
        <Choice
          title={offer.status === 'disputed' ? 'Give up the fee' : 'Pull out'}
          action={
            <Confirm
              label={offer.status === 'disputed' ? 'Give up the fee' : 'Back out'}
              sure={`Yes, return ${fee} to the employer`}
              disabled={busy}
              onConfirm={() => run('Backing out', () => chain.backOut(me, contract, offer.id))}
            />
          }
        >
          The {fee} goes back to the employer. You pay nothing.
        </Choice>
      )}
      {has('close') && (
        <Choice
          title="Return the fee to the employer"
          action={
            <button
              type="button"
              disabled={busy}
              onClick={() => run('Closing', () => chain.close(me, contract, offer.id))}
            >
              Close the offer
            </button>
          }
        >
          {offer.candidateConfirmed
            ? 'The candidate confirmed the start and a week has passed.'
            : offer.employerConfirmed
              ? 'The employer confirmed the start and the candidate did not object in time.'
              : 'The claim stood open for twelve weeks and was not used.'}{' '}
          Anyone can close it (since {when(closeFrom(offer, week))}).
        </Choice>
      )}

      {has('proposeSplit') && (
        <Choice
          title="Agree a split"
          action={
            theirSplit ? (
              <Confirm
                tone="plain"
                label={`Agree: ${dollars(offer.splitRequest!.toCandidate)} to the candidate`}
                sure="Yes, split it"
                disabled={busy}
                onConfirm={() =>
                  run('Splitting', () =>
                    chain.proposeSplit(me, contract, offer.id, offer.splitRequest!.toCandidate),
                  )
                }
              />
            ) : null
          }
        >
          {theirSplit &&
            `The ${other} proposes ${dollars(offer.splitRequest!.toCandidate)} to the candidate and ${dollars(offer.fee - offer.splitRequest!.toCandidate)} back to the employer. Or name another amount. `}
          {mySplit &&
            `You proposed ${dollars(offer.splitRequest!.toCandidate)} to the candidate. It happens when the ${other} agrees. `}
          <span className="row">
            <input
              aria-label="Candidate’s share"
              placeholder="Candidate’s share, $"
              value={split}
              onChange={(e) => setSplit(e.target.value)}
              inputMode="decimal"
            />
            <button
              type="button"
              disabled={busy || splitAmount === null || splitAmount > offer.fee}
              onClick={() =>
                run('Proposing a split', () =>
                  chain.proposeSplit(me, contract, offer.id, splitAmount!),
                )
              }
            >
              Propose
            </button>
          </span>
        </Choice>
      )}
      {has('proposeStart') && (
        <Choice
          title="Move the start date"
          action={
            theirDate ? (
              <Confirm
                tone="plain"
                label="Agree to the new date"
                sure={`Yes, start ${when(offer.startRequest!.start)}`}
                disabled={busy || offer.startRequest!.start <= now}
                onConfirm={() =>
                  run('Moving the date', () =>
                    chain.proposeStart(me, contract, offer.id, offer.startRequest!.start),
                  )
                }
              />
            ) : null
          }
        >
          {theirDate && `The ${other} asks to start on ${when(offer.startRequest!.start)}. `}
          {myDate && `You asked for ${when(offer.startRequest!.start)}. Waiting for the ${other}. `}
          Nothing changes unless both name the same date. Asking does not pause the {span(
            week,
          )}{' '}
          silence rule.
          <span className="row">
            <input
              aria-label="New start date"
              type="datetime-local"
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const start = fromInput(newStart);
                if (start)
                  run('Asking to move the date', () =>
                    chain.proposeStart(me, contract, offer.id, start),
                  );
              }}
            >
              Ask to move
            </button>
          </span>
        </Choice>
      )}
      <Status {...task} />
    </section>
  );
}
