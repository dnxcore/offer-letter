import { StrKey } from '@stellar/stellar-sdk';
import { useState, type FormEvent } from 'react';
import { post } from '../chain/offers.ts';
import { DEPLOYMENT } from '../deployment.ts';
import { nextMonday, sampleLetter } from '../model/sample.ts';
import { offerPath, useTask } from '../hooks.ts';
import { hashBytes, hashText, withReference } from '../model/letter.ts';
import { parseDollars } from '../model/money.ts';
import { fromInput, toInput } from '../model/time.ts';
import { restore, saveLetter, type Person } from '../session.ts';
import { Status } from './bits.tsx';

type Clock = 'real' | 'demo';

export function NewOffer({ person }: { person: Person }) {
  const task = useTask();
  const monday = Math.floor(nextMonday().getTime() / 1000);
  const [candidate, setCandidate] = useState('');
  const [clock, setClock] = useState<Clock>('real');
  const [fee, setFee] = useState('2,000');
  const [start, setStart] = useState(toInput(monday));
  const [acceptBy, setAcceptBy] = useState('');
  const [text, setText] = useState(() => sampleLetter(new Date(monday * 1000)));
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const here = restore('candidate')?.signer.publicKey;

  function startIn(minutes: number) {
    setClock('demo');
    setStart(toInput(Math.floor(Date.now() / 1000) + minutes * 60 + 59));
    setAcceptBy('');
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const now = Math.floor(Date.now() / 1000);
    const startsAt = fromInput(start);
    const deadline = acceptBy
      ? fromInput(acceptBy)
      : startsAt && Math.min(startsAt, now + 5 * 86_400);
    const amount = parseDollars(fee);
    const to = candidate.trim();

    const found = !StrKey.isValidEd25519PublicKey(to)
      ? 'Enter the candidate’s Stellar address. It starts with G.'
      : to === person.signer.publicKey
        ? 'The candidate must be a different account from yours.'
        : !amount
          ? 'Enter the break fee as a number of dollars.'
          : !startsAt || startsAt <= now
            ? 'The start date must be in the future.'
            : !deadline || deadline <= now || deadline > startsAt
              ? 'The accept-by time must be between now and the start date.'
              : !file && !text.trim()
                ? 'Write the letter or choose its file.'
                : null;
    setProblem(found);
    if (found || !amount || !startsAt || !deadline) return;

    void task.run('Posting the offer and locking the fee', async () => {
      let letterHash: string;
      if (file) {
        letterHash = await hashBytes(new Uint8Array(await file.arrayBuffer()));
      } else {
        const letter = withReference(text);
        letterHash = await hashText(letter);
        saveLetter(letterHash, letter);
      }
      const contract = DEPLOYMENT.contracts[clock];
      const sent = await post(person.signer, contract, {
        candidate: to,
        letterHash,
        fee: amount,
        start: startsAt,
        acceptBy: deadline,
      });
      location.hash = offerPath(contract, sent.id);
      return sent;
    });
  }

  return (
    <section className="card">
      <h2>New offer</h2>
      <form onSubmit={submit}>
        <label>
          Candidate’s address
          <input
            name="candidate"
            value={candidate}
            onChange={(e) => setCandidate(e.target.value)}
            placeholder="G…"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        {here && here !== person.signer.publicKey && candidate !== here && (
          <button type="button" className="quiet" onClick={() => setCandidate(here)}>
            Use the candidate account in this browser
          </button>
        )}
        <label>
          Break fee, in test dollars
          <input
            name="fee"
            value={fee}
            onChange={(e) => setFee(e.target.value)}
            inputMode="decimal"
          />
        </label>

        <fieldset>
          <legend>Clock</legend>
          <label className="inline">
            <input type="radio" checked={clock === 'real'} onChange={() => setClock('real')} />
            Real: a week is 7 days
          </label>
          <label className="inline">
            <input type="radio" checked={clock === 'demo'} onChange={() => setClock('demo')} />
            Demo: a “week” is 1 minute
          </label>
        </fieldset>

        <div className="two">
          <label>
            Start date
            <input
              name="start"
              type="datetime-local"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            Accept by (optional)
            <input
              name="acceptBy"
              type="datetime-local"
              value={acceptBy}
              onChange={(e) => setAcceptBy(e.target.value)}
            />
          </label>
        </div>
        <div className="row">
          <span className="muted">For trying it out:</span>
          <button type="button" className="quiet" onClick={() => startIn(2)}>
            Start in about 3 minutes (demo clock)
          </button>
        </div>

        <label>
          Offer letter
          <textarea
            rows={9}
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={!!file}
          />
        </label>
        <label>
          …or choose the letter’s file (PDF or anything else)
          <input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <p className="muted">
          Only the letter’s SHA-256 fingerprint goes on chain. The letter and the name in it stay
          with you. Send the candidate the exact file.
        </p>

        <button type="submit" className="primary" disabled={!!task.busy}>
          Post the offer and lock the fee
        </button>
        {problem && (
          <p className="note bad" role="alert">
            {problem}
          </p>
        )}
        <Status {...task} />
      </form>
    </section>
  );
}
