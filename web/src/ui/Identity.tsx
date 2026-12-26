import { balanceOf, drip } from '../chain/offers.ts';
import { DEPLOYMENT } from '../deployment.ts';
import { usePolled, useTask } from '../hooks.ts';
import { dollars } from '../model/money.ts';
import type { Role } from '../model/offer.ts';
import { createTestAccount, forget, rememberFreighter, type Person } from '../session.ts';
import { connectFreighter } from '../wallet.ts';
import { Confirm, Copy, Ref, Status } from './bits.tsx';

/** Who you are in one role: an address, its money, and how to get one. */
export function Identity({
  role,
  person,
  onChange,
}: {
  role: Role;
  person: Person | null;
  onChange: (person: Person | null) => void;
}) {
  const task = useTask();
  const address = person?.signer.publicKey ?? '';
  const balance = usePolled(
    async () => (address ? balanceOf(DEPLOYMENT.token.contract, address) : null),
    address,
    6000,
  );

  if (!person) {
    return (
      <section className="card">
        <h2>Your {role} account</h2>
        <p>
          A test account lives in this browser and is worth nothing. It takes a few seconds to make.
        </p>
        <div className="row">
          <button
            type="button"
            className="primary"
            disabled={!!task.busy}
            onClick={() =>
              void task.run('Making a test account', async () => {
                onChange(await createTestAccount(role));
              })
            }
          >
            Make a test account
          </button>
          <button
            type="button"
            disabled={!!task.busy}
            onClick={() =>
              void task.run('Connecting Freighter', async () => {
                onChange(rememberFreighter(role, await connectFreighter()));
              })
            }
          >
            Connect Freighter
          </button>
        </div>
        <Status {...task} />
      </section>
    );
  }

  return (
    <section className="card">
      <h2>Your {role} account</h2>
      <p className="address" data-testid={`${role}-address`}>
        {address}
      </p>
      <div className="row">
        <Copy text={address} label="Copy address" />
        <Ref kind="account" id={address} label="Explorer" />
        <span className="muted">{person.kind} · testnet</span>
        <Confirm
          tone="plain"
          label="Forget"
          sure={person.kind === 'Freighter' ? 'Yes, disconnect' : 'Yes, delete this key for good'}
          onConfirm={() => {
            forget(role);
            onChange(null);
          }}
        />
      </div>
      <div className="row balance">
        <span>
          Balance <strong>{balance.data === null ? '…' : dollars(balance.data)}</strong> test
          dollars
        </span>
        {role === 'employer' && (
          <button
            type="button"
            disabled={!!task.busy}
            onClick={() =>
              void task.run('Getting 5,000 test dollars', async () => {
                const sent = await drip(person.signer, DEPLOYMENT.faucet);
                await balance.reload();
                return sent;
              })
            }
          >
            Get 5,000 test dollars
          </button>
        )}
      </div>
      <Status {...task} />
    </section>
  );
}
