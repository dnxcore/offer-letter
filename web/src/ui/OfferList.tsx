import { readAllOffers } from '../chain/offers.ts';
import { DEPLOYMENT } from '../deployment.ts';
import { offerPath, usePolled } from '../hooks.ts';
import { dollars } from '../model/money.ts';
import { headline, type Offer, type Role } from '../model/offer.ts';
import { when } from '../model/time.ts';
import { short } from './bits.tsx';

interface Listed {
  contract: string;
  demo: boolean;
  offer: Offer;
}

/** Every offer on both contracts where this address has the given role. */
async function mine(role: Role, address: string): Promise<Listed[]> {
  const sides = [
    { contract: DEPLOYMENT.contracts.real, demo: false },
    { contract: DEPLOYMENT.contracts.demo, demo: true },
  ];
  const lists = await Promise.all(
    sides.map(async (side) =>
      (await readAllOffers(side.contract))
        .filter((offer) => offer[role] === address)
        .map((offer) => ({ ...side, offer })),
    ),
  );
  return lists.flat();
}

export function OfferList({ role, address }: { role: Role; address: string }) {
  const list = usePolled(() => mine(role, address), `${role}:${address}`, 12_000);

  return (
    <section className="card">
      <h2>{role === 'employer' ? 'Offers you have made' : 'Offers made to you'}</h2>
      {list.error && <p className="note bad">{list.error}</p>}
      {!list.data && !list.error && <p className="muted">Reading from the network…</p>}
      {list.data?.length === 0 && (
        <p className="muted">
          {role === 'employer'
            ? 'None yet. Post one below.'
            : 'None yet. Give your address to the employer, and the offer will appear here.'}
        </p>
      )}
      <ul className="offers">
        {list.data?.map(({ contract, demo, offer }) => {
          const line = headline(offer, dollars(offer.fee), dollars(offer.paidToCandidate));
          return (
            <li key={`${contract}:${offer.id}`}>
              <a href={offerPath(contract, offer.id)}>
                <span className={`dot ${line.tone}`} />
                <span>
                  <strong>{line.title}</strong>
                  <small>
                    Offer {offer.id}
                    {demo ? ' · demo clock' : ''} · starts {when(offer.start)} ·{' '}
                    {role === 'employer'
                      ? `to ${short(offer.candidate)}`
                      : `from ${short(offer.employer)}`}
                  </small>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
