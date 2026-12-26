import { setUpDemo, type Scenario } from '../demo.ts';
import { offerPath, useTask } from '../hooks.ts';
import { Status } from './bits.tsx';

export function Home({ onPeople }: { onPeople: () => void }) {
  const task = useTask();

  function start(scenario: Scenario) {
    void task.run('Setting up', async () => {
      const { contract, id } = await setUpDemo(scenario, task.setBusy);
      onPeople();
      location.hash = offerPath(contract, id);
    });
  }

  return (
    <>
      <section className="pitch">
        <h2>A job offer that pays you if it is withdrawn</h2>
        <p>
          The employer locks a break fee with the offer. Withdraw the offer and the candidate is
          paid at once. Start the job and the fee goes back. The candidate can see the money on
          chain before resigning.
        </p>
      </section>

      <section className="card">
        <h2>Try it, playing both sides</h2>
        <p>
          One press makes two test accounts in this browser and posts a real offer on Stellar
          testnet. It takes about 20 seconds. No wallet, sign-up or real money.
        </p>
        <div className="row">
          <button
            type="button"
            className="primary"
            disabled={!!task.busy}
            onClick={() => start('monday')}
          >
            Offer starting Monday
          </button>
          <button type="button" disabled={!!task.busy} onClick={() => start('soon')}>
            Offer starting in 3 minutes (demo clock)
          </button>
        </div>
        <p className="muted">
          On the first, try accepting and withdrawing. On the second, try confirming the start, or
          wait about four minutes and claim as the candidate after the employer’s silence.
        </p>
        <Status {...task} />
      </section>

      <section className="endings">
        <article className="card">
          <h3>Withdrawn</h3>
          <p>The candidate is paid in the same transaction the employer withdraws in.</p>
        </article>
        <article className="card">
          <h3>Started</h3>
          <p>Both confirm the start. The fee goes back to the employer.</p>
        </article>
        <article className="card">
          <h3>Silence</h3>
          <p>The employer says nothing for a week past the start date. The candidate claims.</p>
        </article>
      </section>

      <p className="muted">
        This sits beside an employment contract and does not replace one. It cannot tell whether
        anyone turned up to work.
      </p>
    </>
  );
}
