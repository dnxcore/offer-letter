import { useState, type ReactNode } from 'react';
import { explorer } from '../chain/network.ts';
import { DEMO_WEEK } from '../deployment.ts';
import { span } from '../model/time.ts';

export function short(id: string): string {
  return `${id.slice(0, 4)}…${id.slice(-4)}`;
}

export function Ref({
  kind,
  id,
  label,
}: {
  kind: 'contract' | 'tx' | 'account';
  id: string;
  label?: string;
}) {
  return (
    <a className="ref" href={explorer(kind, id)} target="_blank" rel="noreferrer" title={id}>
      {label ?? short(id)} ↗
    </a>
  );
}

export function Copy({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="quiet"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? 'Copied' : label}
    </button>
  );
}

export function download(name: string, text: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Shown wherever a contract counts a week as something shorter than seven days. */
export function ClockNotice({ week }: { week: number }) {
  if (week >= 7 * 86_400) return null;
  return (
    <p className="clock" role="note">
      <strong>Demo clock.</strong> On this contract a “week” lasts {span(week)}
      {week === DEMO_WEEK ? '' : ' (not the usual demo length)'}. The real contract uses 7 days.
    </p>
  );
}

export function Status({
  busy,
  error,
  done,
}: {
  busy: string | null;
  error: string | null;
  done: { label: string; hash: string | null } | null;
}) {
  return (
    <div aria-live="polite">
      {busy && (
        <p className="note busy">
          <span className="spinner" /> {busy}…
        </p>
      )}
      {error && (
        <p className="note bad" role="alert">
          {error}
        </p>
      )}
      {done?.hash && (
        <p className="note good">
          {done.label}: done. <Ref kind="tx" id={done.hash} label="See the transaction" />
        </p>
      )}
    </div>
  );
}

/** A button that asks once more before doing something that cannot be undone. */
export function Confirm({
  label,
  sure,
  onConfirm,
  disabled,
  tone = 'danger',
}: {
  label: string;
  sure: string;
  onConfirm: () => void;
  disabled?: boolean;
  tone?: 'danger' | 'plain';
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className={tone} disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <span className="confirm">
      <button
        type="button"
        className={tone === 'danger' ? 'danger solid' : 'primary'}
        disabled={disabled}
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {sure}
      </button>
      <button type="button" className="quiet" onClick={() => setAsking(false)}>
        Not now
      </button>
    </span>
  );
}

export function Choice({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action: ReactNode;
}) {
  return (
    <div className="choice">
      <div>
        <h4>{title}</h4>
        <p>{children}</p>
      </div>
      <div className="choice-action">{action}</div>
    </div>
  );
}
