import { useState } from 'react';
import { hashBytes, hashText } from '../model/letter.ts';
import { savedLetter } from '../session.ts';
import { download } from './bits.tsx';

/** Compares a letter with the posted fingerprint, here in the browser. */
export function LetterCheck({
  posted,
  onResult,
}: {
  posted: string;
  onResult: (matches: boolean) => void;
}) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ hash: string; from: string } | null>(null);
  const saved = savedLetter(posted);
  const matches = found?.hash === posted;

  function set(result: { hash: string; from: string } | null) {
    setFound(result);
    onResult(result?.hash === posted);
  }

  async function check(value: string) {
    setText(value);
    set(value.trim() ? { hash: await hashText(value), from: 'The text you pasted' } : null);
  }

  return (
    <section className="card">
      <h2>Is your letter the one that was posted?</h2>
      <p className="muted">
        Paste the text or choose the file you were sent. It is checked in this browser and never
        uploaded.
      </p>
      <textarea
        aria-label="Paste your offer letter"
        rows={6}
        value={text}
        placeholder="Paste your offer letter here"
        onChange={(e) => void check(e.target.value)}
      />
      <div className="row">
        <label className="file">
          Choose the file
          <input
            type="file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setText('');
              void file
                .arrayBuffer()
                .then((bytes) => hashBytes(new Uint8Array(bytes)))
                .then((hash) => set({ hash, from: file.name }));
              e.target.value = '';
            }}
          />
        </label>
        {saved && (
          <>
            <button type="button" className="quiet" onClick={() => void check(saved)}>
              Paste the copy this browser wrote
            </button>
            <button
              type="button"
              className="quiet"
              onClick={() => download('offer-letter.txt', saved)}
            >
              Download it
            </button>
          </>
        )}
      </div>
      {found && (
        <p className={`note ${matches ? 'good' : 'bad'}`} data-testid="letter-result">
          {matches
            ? `It matches. ${found.from} is exactly what the employer posted.`
            : `It does not match. ${found.from} differs from the posted letter, even if only by one character.`}
        </p>
      )}
      <dl className="hashes">
        <dt>Posted on chain</dt>
        <dd>{posted}</dd>
        {found && (
          <>
            <dt>Yours</dt>
            <dd>{found.hash}</dd>
          </>
        )}
      </dl>
    </section>
  );
}
