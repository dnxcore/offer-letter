//! The same money paths against the wasm files that get deployed, not the Rust source.
//! Build them first: `stellar contract build`.

use soroban_sdk::{
    testutils::{Address as _, Ledger as _},
    token, Address, BytesN, Env,
};

mod offer {
    soroban_sdk::contractimport!(file = "../../target/wasm32v1-none/release/offer.wasm");
}
mod faucet {
    soroban_sdk::contractimport!(file = "../../target/wasm32v1-none/release/faucet.wasm");
}

const WEEK: u64 = 7 * 24 * 60 * 60;
const NOW: u64 = 1_800_000_000;
const START: u64 = NOW + 14 * 24 * 60 * 60;
const FEE: i128 = 2_000 * 10_000_000;
const DRIP: i128 = 5_000 * 10_000_000;
/// The contract's `PAGE_LIMIT`.
const PAGE: u32 = 40;

struct World {
    env: Env,
    offers: Address,
    dollar: Address,
    employer: Address,
    candidate: Address,
}

/// Deploys both wasm files the way the deploy script does: the faucet becomes the admin of the
/// test dollar, and the employer gets money from it.
fn world() -> World {
    let env = Env::default();
    env.ledger().with_mut(|l| {
        l.timestamp = NOW;
        l.max_entry_ttl = 3_110_400;
    });
    env.mock_all_auths_allowing_non_root_auth();

    let dollar = env
        .register_stellar_asset_contract_v2(Address::generate(&env))
        .address();
    let faucet_id = env.register(faucet::WASM, (dollar.clone(),));
    token::StellarAssetClient::new(&env, &dollar).set_admin(&faucet_id);
    let offers = env.register(offer::WASM, (dollar.clone(), WEEK));
    let employer = Address::generate(&env);
    faucet::Client::new(&env, &faucet_id).drip(&employer);

    World {
        offers,
        dollar,
        employer,
        candidate: Address::generate(&env),
        env,
    }
}

impl World {
    fn client(&self) -> offer::Client<'_> {
        offer::Client::new(&self.env, &self.offers)
    }

    fn accepted(&self) -> u32 {
        let hash = BytesN::from_array(&self.env, &[7; 32]);
        let id = self.client().post(
            &self.employer,
            &self.candidate,
            &hash,
            &FEE,
            &START,
            &(NOW + 1000),
        );
        self.client().accept(&id, &hash, &START);
        id
    }

    /// A second offer and later ones, for a fee of one unit, to fill a page.
    fn post_small(&self) {
        let hash = BytesN::from_array(&self.env, &[7; 32]);
        self.client().post(
            &self.employer,
            &self.candidate,
            &hash,
            &1,
            &START,
            &(NOW + 1000),
        );
    }

    fn balance(&self, who: &Address) -> i128 {
        token::Client::new(&self.env, &self.dollar).balance(who)
    }

    fn at(&self, time: u64) {
        self.env.ledger().with_mut(|l| l.timestamp = time);
    }
}

#[test]
fn withdrawn_pays_the_candidate() {
    let w = world();
    let id = w.accepted();

    w.client().withdraw(&id);

    assert_eq!(w.client().get(&id).status, offer::Status::Withdrawn);
    assert_eq!(w.balance(&w.candidate), FEE);
    assert_eq!(w.balance(&w.employer), DRIP - FEE);
    assert_eq!(w.balance(&w.offers), 0);
}

#[test]
fn a_confirmed_start_refunds_the_employer() {
    let w = world();
    let id = w.accepted();
    w.at(START);

    w.client().confirm_start(&id, &w.employer);
    w.client().confirm_start(&id, &w.candidate);

    assert_eq!(w.client().get(&id).status, offer::Status::Started);
    assert_eq!(w.balance(&w.employer), DRIP);
}

#[test]
fn silence_lets_the_candidate_claim_after_a_week() {
    let w = world();
    let id = w.accepted();

    w.at(START + WEEK - 1);
    assert!(w.client().try_claim(&id).is_err());
    w.at(START + WEEK);
    w.client().claim(&id);

    assert_eq!(w.client().get(&id).status, offer::Status::Claimed);
    assert_eq!(w.balance(&w.candidate), FEE);
}

#[test]
fn a_disputed_fee_is_split_only_when_both_agree() {
    let w = world();
    let id = w.accepted();
    w.at(START);
    w.client().report_no_show(&id);
    w.client().propose_split(&id, &w.candidate, &(FEE / 4));
    assert_eq!(w.balance(&w.offers), FEE);

    w.client().propose_split(&id, &w.employer, &(FEE / 4));

    assert_eq!(w.balance(&w.candidate), FEE / 4);
    assert_eq!(w.balance(&w.employer), DRIP - FEE / 4);
}

#[test]
fn every_call_fits_in_one_transaction() {
    let w = world();
    let id = w.accepted();
    for _ in 1..PAGE {
        w.post_small();
    }
    let used = |w: &World| w.env.cost_estimate().resources();

    assert_eq!(w.client().page(&1, &PAGE).len(), PAGE);
    let page = used(&w);
    w.client().withdraw(&id);
    let withdraw = used(&w);

    // Testnet allows 400 million instructions and 200 disk entry reads per transaction
    // (`stellar network settings`, read 26 December 2026).
    for cost in [page, withdraw] {
        assert!(cost.instructions < 400_000_000, "{cost:?}");
        assert!(
            cost.disk_read_entries + cost.memory_read_entries <= 200,
            "{cost:?}"
        );
    }
}
