import { StrKey } from '@stellar/stellar-sdk';
import { useState } from 'react';
import { useRoute } from '../hooks.ts';
import type { Role } from '../model/offer.ts';
import { restore, type Person } from '../session.ts';
import { Home } from './Home.tsx';
import { Identity } from './Identity.tsx';
import { NewOffer } from './NewOffer.tsx';
import { OfferList } from './OfferList.tsx';
import { OfferPage } from './OfferPage.tsx';

const load = () => ({ employer: restore('employer'), candidate: restore('candidate') });

export function App() {
  const route = useRoute();
  const [people, setPeople] = useState<Record<Role, Person | null>>(load);
  const onPerson = (role: Role, person: Person | null) =>
    setPeople((old) => ({ ...old, [role]: person }));

  const [page, contract, number] = route;
  const role = page === 'employer' || page === 'candidate' ? page : null;

  return (
    <>
      <header className="top">
        <a href="#/" className="brand">
          Offer Letter
        </a>
        <nav>
          <a href="#/employer" aria-current={page === 'employer' ? 'page' : undefined}>
            Employer
          </a>
          <a href="#/candidate" aria-current={page === 'candidate' ? 'page' : undefined}>
            Candidate
          </a>
          <span className="chip">Stellar testnet</span>
        </nav>
      </header>
      <main>
        {role ? (
          <>
            <Identity
              key={role}
              role={role}
              person={people[role]}
              onChange={(person) => onPerson(role, person)}
            />
            {people[role] && (
              <>
                <OfferList role={role} address={people[role].signer.publicKey} />
                {role === 'employer' && (
                  <NewOffer key={people[role].signer.publicKey} person={people[role]} />
                )}
              </>
            )}
          </>
        ) : page === 'offer' &&
          contract &&
          StrKey.isValidContract(contract) &&
          /^\d{1,9}$/.test(number ?? '') ? (
          <OfferPage
            key={`${contract}:${number}`}
            contract={contract}
            id={Number(number)}
            people={people}
            onPerson={onPerson}
          />
        ) : page ? (
          <p className="note bad">
            There is no page here. <a href="#/">Go to the start</a>.
          </p>
        ) : (
          <Home onPeople={() => setPeople(load())} />
        )}
      </main>
      <footer>
        Testnet only, test money only. The contract is unaudited. This is not legal advice and does
        not replace a contract of employment.
      </footer>
    </>
  );
}
