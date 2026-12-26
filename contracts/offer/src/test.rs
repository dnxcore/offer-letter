#![cfg(test)]

extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{
        storage::Persistent as _, Address as _, AuthorizedFunction, Ledger as _, MockAuth,
        MockAuthInvoke,
    },
    token, Address, BytesN, Env, IntoVal,
};

/// The real week, which is what every test here uses unless it says otherwise.
const WEEK: u64 = 7 * 24 * 60 * 60;
const NOW: u64 = 1_800_000_000;
const START: u64 = NOW + 14 * 24 * 60 * 60;
const ACCEPT_BY: u64 = NOW + 3 * 24 * 60 * 60;
/// $2,000.
const FEE: i128 = 2_000 * 10_000_000;
const FUNDS: i128 = 10_000 * 10_000_000;
/// The longest a ledger entry can live on testnet, about 180 days.
const MAX_TTL: u32 = 3_110_400;

struct World {
    env: Env,
    contract: Address,
    token: Address,
    employer: Address,
    candidate: Address,
}

impl World {
    fn new() -> World {
        World::with_week(WEEK)
    }

    fn with_week(week: u64) -> World {
        let env = Env::default();
        env.ledger().with_mut(|l| {
            l.timestamp = NOW;
            l.max_entry_ttl = MAX_TTL;
        });
        env.mock_all_auths();

        let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
        let token = sac.address();
        let employer = Address::generate(&env);
        let candidate = Address::generate(&env);
        token::StellarAssetClient::new(&env, &token).mint(&employer, &FUNDS);
        let contract = env.register(OfferLetter, (token.clone(), week));

        World {
            env,
            contract,
            token,
            employer,
            candidate,
        }
    }

    fn client(&self) -> OfferLetterClient<'_> {
        OfferLetterClient::new(&self.env, &self.contract)
    }

    fn hash(&self) -> BytesN<32> {
        BytesN::from_array(&self.env, &[7; 32])
    }

    fn post(&self) -> u32 {
        self.client().post(
            &self.employer,
            &self.candidate,
            &self.hash(),
            &FEE,
            &START,
            &ACCEPT_BY,
        )
    }

    fn accepted(&self) -> u32 {
        let id = self.post();
        self.client().accept(&id, &self.hash(), &START);
        id
    }

    fn disputed(&self) -> u32 {
        let id = self.accepted();
        self.at(START);
        self.client().report_no_show(&id);
        id
    }

    fn at(&self, time: u64) {
        self.env.ledger().with_mut(|l| l.timestamp = time);
    }

    fn balance(&self, who: &Address) -> i128 {
        token::Client::new(&self.env, &self.token).balance(who)
    }

    fn status(&self, id: u32) -> Status {
        self.client().get(&id).status
    }

    /// The candidate and the employer hold `candidate` and the rest of the funds, the contract
    /// holds nothing, and nothing is still counted as locked.
    fn assert_paid_out(&self, to_candidate: i128) {
        assert_eq!(self.balance(&self.candidate), to_candidate);
        assert_eq!(self.balance(&self.employer), FUNDS - to_candidate);
        assert_eq!(self.balance(&self.contract), 0);
        assert_eq!(self.client().terms().locked, 0);
    }

    /// The fee is still in the contract.
    fn assert_locked(&self) {
        assert_eq!(self.balance(&self.candidate), 0);
        assert_eq!(self.balance(&self.contract), FEE);
        assert_eq!(self.client().terms().locked, FEE);
    }
}

fn fails<T: core::fmt::Debug, E: core::fmt::Debug>(
    result: Result<T, Result<soroban_sdk::Error, E>>,
    error: Error,
) {
    assert_eq!(
        result.unwrap_err().unwrap(),
        soroban_sdk::Error::from_contract_error(error as u32)
    );
}

#[test]
fn posting_locks_the_fee() {
    let w = World::new();
    let id = w.post();

    assert_eq!(id, 1);
    w.assert_locked();
    assert_eq!(w.balance(&w.employer), FUNDS - FEE);

    let offer = w.client().get(&id);
    assert_eq!(offer.status, Status::Offered);
    assert_eq!(offer.letter_hash, w.hash());
    assert_eq!(
        (offer.fee, offer.start, offer.accept_by),
        (FEE, START, ACCEPT_BY)
    );
}

#[test]
fn posting_needs_sensible_terms() {
    let w = World::new();
    let c = w.client();
    let post = |fee: i128, start: u64, accept_by: u64| {
        c.try_post(
            &w.employer,
            &w.candidate,
            &w.hash(),
            &fee,
            &start,
            &accept_by,
        )
    };

    fails(post(0, START, ACCEPT_BY), Error::BadFee);
    fails(post(-1, START, ACCEPT_BY), Error::BadFee);
    fails(post(FEE, NOW, NOW), Error::BadDates);
    fails(post(FEE, NOW + MAX_AHEAD + 1, ACCEPT_BY), Error::BadDates);
    fails(post(FEE, START, NOW), Error::BadDates);
    fails(post(FEE, START, START + 1), Error::BadDates);
    fails(
        c.try_post(
            &w.employer,
            &w.employer,
            &w.hash(),
            &FEE,
            &START,
            &ACCEPT_BY,
        ),
        Error::SamePerson,
    );
    assert_eq!(w.client().terms().count, 0);
    assert_eq!(w.balance(&w.employer), FUNDS);
}

#[test]
fn posting_is_signed_by_the_employer_only() {
    let w = World::new();
    w.post();

    let auths = w.env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, w.employer);
    let AuthorizedFunction::Contract((contract, _, _)) = &auths[0].1.function else {
        panic!("expected a contract call");
    };
    assert_eq!(contract, &w.contract);
    // The only thing under it is the transfer of the fee.
    assert_eq!(auths[0].1.sub_invocations.len(), 1);
}

#[test]
fn accepting_binds_the_letter_and_the_date_the_candidate_saw() {
    let w = World::new();
    let id = w.post();
    let other = BytesN::from_array(&w.env, &[8; 32]);

    fails(
        w.client().try_accept(&id, &other, &START),
        Error::TermsChanged,
    );
    fails(
        w.client().try_accept(&id, &w.hash(), &(START + 1)),
        Error::TermsChanged,
    );
    w.client().accept(&id, &w.hash(), &START);
    assert_eq!(w.env.auths()[0].0, w.candidate);
    assert_eq!(w.status(id), Status::Accepted);
    w.assert_locked();
}

#[test]
fn an_offer_cannot_be_accepted_after_its_deadline() {
    let w = World::new();
    let id = w.post();
    w.at(ACCEPT_BY);

    fails(
        w.client().try_accept(&id, &w.hash(), &START),
        Error::TooLateToAccept,
    );
}

// The three endings.

#[test]
fn withdrawing_pays_the_candidate_at_once() {
    let w = World::new();
    let id = w.accepted();

    w.client().withdraw(&id);

    assert_eq!(w.env.auths()[0].0, w.employer);
    assert_eq!(w.status(id), Status::Withdrawn);
    assert_eq!(w.client().get(&id).paid_to_candidate, FEE);
    w.assert_paid_out(FEE);
}

#[test]
fn both_confirming_the_start_returns_the_fee() {
    let w = World::new();
    let id = w.accepted();
    w.at(START);

    w.client().confirm_start(&id, &w.employer);
    w.assert_locked();
    w.client().confirm_start(&id, &w.candidate);

    assert_eq!(w.status(id), Status::Started);
    w.assert_paid_out(0);
}

#[test]
fn confirming_works_in_either_order() {
    let w = World::new();
    let id = w.accepted();
    w.at(START);

    w.client().confirm_start(&id, &w.candidate);
    w.client().confirm_start(&id, &w.employer);

    assert_eq!(w.status(id), Status::Started);
    w.assert_paid_out(0);
}

#[test]
fn nobody_can_confirm_before_the_start_date() {
    let w = World::new();
    let id = w.accepted();
    w.at(START - 1);

    fails(
        w.client().try_confirm_start(&id, &w.employer),
        Error::TooEarly,
    );
    fails(
        w.client().try_confirm_start(&id, &w.candidate),
        Error::TooEarly,
    );
}

#[test]
fn a_silent_employer_loses_the_fee_after_a_real_week_and_not_before() {
    let w = World::new();
    let id = w.accepted();

    w.at(START + WEEK - 1);
    fails(w.client().try_claim(&id), Error::TooEarly);
    w.assert_locked();

    w.at(START + WEEK);
    w.client().claim(&id);

    assert_eq!(w.env.auths()[0].0, w.candidate);
    assert_eq!(w.status(id), Status::Claimed);
    w.assert_paid_out(FEE);
}

#[test]
fn an_employer_who_confirmed_is_not_silent() {
    let w = World::new();
    let id = w.accepted();
    w.at(START);
    w.client().confirm_start(&id, &w.employer);
    w.at(START + WEEK);

    fails(w.client().try_claim(&id), Error::NotSilent);
}

#[test]
fn a_candidate_who_confirmed_cannot_claim() {
    let w = World::new();
    let id = w.accepted();
    w.at(START);
    w.client().confirm_start(&id, &w.candidate);
    w.at(START + WEEK);

    fails(w.client().try_claim(&id), Error::NotSilent);
}

#[test]
fn a_late_confirmation_cannot_shut_off_an_open_claim() {
    let w = World::new();
    let id = w.accepted();
    w.at(START + WEEK);

    fails(
        w.client().try_confirm_start(&id, &w.employer),
        Error::TooLate,
    );
    w.client().claim(&id);
    w.assert_paid_out(FEE);
}

#[test]
fn a_late_employer_can_still_answer_a_candidate_who_confirmed() {
    let w = World::new();
    let id = w.accepted();
    w.at(START);
    w.client().confirm_start(&id, &w.candidate);
    w.at(START + 3 * WEEK);

    w.client().confirm_start(&id, &w.employer);

    w.assert_paid_out(0);
}

// Money left behind by silence.

#[test]
fn only_the_candidate_confirmed_so_the_fee_goes_back_after_a_week() {
    let w = World::new();
    let id = w.accepted();
    w.at(START);
    w.client().confirm_start(&id, &w.candidate);

    w.at(START + WEEK - 1);
    fails(w.client().try_close(&id), Error::TooEarly);
    w.at(START + WEEK);
    w.client().close(&id);

    assert_eq!(w.env.auths().len(), 0, "anyone can close");
    assert_eq!(w.status(id), Status::Started);
    w.assert_paid_out(0);
}

#[test]
fn only_the_employer_confirmed_so_the_candidate_has_another_week_to_object() {
    let w = World::new();
    let id = w.accepted();
    w.at(START);
    w.client().confirm_start(&id, &w.employer);

    w.at(START + 2 * WEEK - 1);
    fails(w.client().try_close(&id), Error::TooEarly);
    w.at(START + 2 * WEEK);
    fails(w.client().try_deny_start(&id), Error::TooLate);
    w.client().close(&id);

    assert_eq!(w.status(id), Status::Started);
    w.assert_paid_out(0);
}

#[test]
fn a_candidate_can_deny_a_false_start_and_the_fee_stays_locked() {
    let w = World::new();
    let id = w.accepted();
    w.at(START);
    w.client().confirm_start(&id, &w.employer);
    w.at(START + 2 * WEEK - 1);

    w.client().deny_start(&id);

    assert_eq!(w.status(id), Status::Disputed);
    w.at(START + 100 * WEEK);
    fails(w.client().try_close(&id), Error::WrongStatus);
    fails(w.client().try_claim(&id), Error::WrongStatus);
    w.assert_locked();
}

#[test]
fn there_is_nothing_to_deny_until_the_employer_has_confirmed() {
    let w = World::new();
    let id = w.accepted();
    w.at(START);
    fails(w.client().try_deny_start(&id), Error::WrongStatus);

    w.client().confirm_start(&id, &w.candidate);
    fails(w.client().try_deny_start(&id), Error::WrongStatus);
}

#[test]
fn a_claim_nobody_uses_lapses_after_twelve_more_weeks() {
    let w = World::new();
    let id = w.accepted();
    let lapses = START + WEEK + CLAIM_WEEKS * WEEK;

    w.at(lapses - 1);
    fails(w.client().try_close(&id), Error::TooEarly);
    w.at(lapses);
    w.client().close(&id);

    assert_eq!(w.status(id), Status::Lapsed);
    w.assert_paid_out(0);
}

#[test]
fn the_candidate_can_claim_until_somebody_closes_a_lapsed_offer() {
    let w = World::new();
    let id = w.accepted();
    w.at(START + 50 * WEEK);

    w.client().claim(&id);

    w.assert_paid_out(FEE);
}

// An offer that is never accepted.

#[test]
fn an_unaccepted_offer_expires_back_to_the_employer() {
    let w = World::new();
    let id = w.post();

    w.at(ACCEPT_BY - 1);
    fails(w.client().try_expire(&id), Error::TooEarly);
    w.at(ACCEPT_BY);
    w.client().expire(&id);

    assert_eq!(w.env.auths().len(), 0, "anyone can expire");
    assert_eq!(w.status(id), Status::Expired);
    w.assert_paid_out(0);
}

#[test]
fn the_employer_can_cancel_before_acceptance_without_paying() {
    let w = World::new();
    let id = w.post();

    w.client().cancel(&id);

    assert_eq!(w.status(id), Status::Cancelled);
    w.assert_paid_out(0);
    fails(
        w.client().try_accept(&id, &w.hash(), &START),
        Error::WrongStatus,
    );
}

#[test]
fn cancel_stops_working_once_accepted() {
    let w = World::new();
    let id = w.accepted();

    fails(w.client().try_cancel(&id), Error::WrongStatus);
    w.assert_locked();
}

#[test]
fn withdraw_is_only_for_accepted_offers() {
    let w = World::new();
    let id = w.post();

    fails(w.client().try_withdraw(&id), Error::WrongStatus);
}

#[test]
fn the_candidate_can_decline() {
    let w = World::new();
    let id = w.post();

    w.client().decline(&id);

    assert_eq!(w.status(id), Status::Declined);
    w.assert_paid_out(0);
}

// The candidate backing out.

#[test]
fn a_candidate_who_backs_out_returns_the_fee() {
    let w = World::new();
    let id = w.accepted();

    w.client().back_out(&id);

    assert_eq!(w.env.auths()[0].0, w.candidate);
    assert_eq!(w.status(id), Status::BackedOut);
    w.assert_paid_out(0);
}

// A changed start date.

#[test]
fn a_start_date_moves_only_when_both_name_the_same_one() {
    let w = World::new();
    let id = w.accepted();
    let later = START + 4 * WEEK;

    w.client().propose_start(&id, &w.employer, &later);
    w.client().propose_start(&id, &w.employer, &later);
    assert_eq!(w.client().get(&id).start, START, "one side is not enough");

    w.client().propose_start(&id, &w.candidate, &(later + 1));
    assert_eq!(
        w.client().get(&id).start,
        START,
        "a counter-offer replaces it"
    );

    w.client().propose_start(&id, &w.employer, &(later + 1));
    let offer = w.client().get(&id);
    assert_eq!(offer.start, later + 1);
    assert_eq!((offer.start_asked_by, offer.start_asked), (None, 0));
}

#[test]
fn a_one_sided_date_change_does_not_stop_the_silence_rule() {
    let w = World::new();
    let id = w.accepted();
    w.client()
        .propose_start(&id, &w.employer, &(START + 52 * WEEK - 14 * 24 * 60 * 60));

    w.at(START + WEEK);
    w.client().claim(&id);

    w.assert_paid_out(FEE);
}

#[test]
fn a_new_date_clears_confirmations_and_moves_the_claim() {
    let w = World::new();
    let id = w.accepted();
    w.at(START);
    w.client().confirm_start(&id, &w.employer);
    let later = START + 2 * WEEK;
    w.client().propose_start(&id, &w.employer, &later);
    w.client().propose_start(&id, &w.candidate, &later);

    assert!(!w.client().get(&id).employer_confirmed);
    w.at(START + WEEK);
    fails(w.client().try_claim(&id), Error::TooEarly);
    w.at(later + WEEK);
    w.client().claim(&id);
    w.assert_paid_out(FEE);
}

#[test]
fn a_new_date_must_be_different_and_in_the_future() {
    let w = World::new();
    let id = w.accepted();

    for bad in [START, NOW, NOW - 1, NOW + MAX_AHEAD + 1] {
        fails(
            w.client().try_propose_start(&id, &w.employer, &bad),
            Error::BadDates,
        );
    }
}

#[test]
fn agreeing_a_new_date_ends_a_dispute() {
    let w = World::new();
    let id = w.disputed();
    let later = START + WEEK;

    w.client().propose_start(&id, &w.candidate, &later);
    w.client().propose_start(&id, &w.employer, &later);

    assert_eq!(w.status(id), Status::Accepted);
    w.assert_locked();
}

// The dispute.

#[test]
fn a_no_show_report_locks_the_fee() {
    let w = World::new();
    let id = w.disputed();

    assert_eq!(w.status(id), Status::Disputed);
    w.at(START + 100 * WEEK);
    fails(w.client().try_claim(&id), Error::WrongStatus);
    fails(w.client().try_close(&id), Error::WrongStatus);
    w.assert_locked();
}

#[test]
fn a_no_show_can_only_be_reported_in_the_week_after_the_start() {
    let w = World::new();
    let id = w.accepted();

    w.at(START - 1);
    fails(w.client().try_report_no_show(&id), Error::TooEarly);
    w.at(START + WEEK);
    fails(w.client().try_report_no_show(&id), Error::TooLate);
    w.at(START + WEEK - 1);
    w.client().report_no_show(&id);
}

#[test]
fn either_side_can_end_a_dispute_by_giving_way() {
    let employer_gives_way = World::new();
    let id = employer_gives_way.disputed();
    employer_gives_way.client().withdraw(&id);
    employer_gives_way.assert_paid_out(FEE);

    let candidate_gives_way = World::new();
    let id = candidate_gives_way.disputed();
    candidate_gives_way.client().back_out(&id);
    candidate_gives_way.assert_paid_out(0);
}

#[test]
fn a_report_made_by_mistake_is_undone_when_both_confirm() {
    let w = World::new();
    let id = w.disputed();

    w.client().confirm_start(&id, &w.employer);
    w.client().confirm_start(&id, &w.candidate);

    assert_eq!(w.status(id), Status::Started);
    w.assert_paid_out(0);
}

#[test]
fn a_report_cancels_the_employers_earlier_confirmation() {
    let w = World::new();
    let id = w.accepted();
    w.at(START);
    w.client().confirm_start(&id, &w.employer);
    w.client().report_no_show(&id);

    w.client().confirm_start(&id, &w.candidate);

    assert_eq!(w.status(id), Status::Disputed);
    w.assert_locked();
}

#[test]
fn a_split_needs_both_to_name_the_same_amount() {
    let w = World::new();
    let id = w.disputed();
    let half = FEE / 2;

    w.client().propose_split(&id, &w.employer, &half);
    w.client().propose_split(&id, &w.employer, &half);
    w.client().propose_split(&id, &w.candidate, &(half + 1));
    w.assert_locked();

    w.client().propose_split(&id, &w.employer, &(half + 1));

    assert_eq!(w.status(id), Status::Settled);
    assert_eq!(w.client().get(&id).paid_to_candidate, half + 1);
    w.assert_paid_out(half + 1);
}

#[test]
fn a_split_stays_within_the_fee_and_needs_a_dispute() {
    let w = World::new();
    let id = w.accepted();
    fails(
        w.client().try_propose_split(&id, &w.employer, &1),
        Error::WrongStatus,
    );

    w.at(START);
    w.client().report_no_show(&id);
    for bad in [-1, FEE + 1] {
        fails(
            w.client().try_propose_split(&id, &w.employer, &bad),
            Error::BadSplit,
        );
    }
}

// Who may do what.

#[test]
fn strangers_cannot_speak_for_either_side() {
    let w = World::new();
    let id = w.disputed();
    let stranger = Address::generate(&w.env);

    fails(
        w.client().try_confirm_start(&id, &stranger),
        Error::NotAParty,
    );
    fails(
        w.client()
            .try_propose_start(&id, &stranger, &(START + WEEK)),
        Error::NotAParty,
    );
    fails(
        w.client().try_propose_split(&id, &stranger, &0),
        Error::NotAParty,
    );
}

#[test]
fn each_action_refuses_the_wrong_signature() {
    let w = World::new();
    let id = w.accepted();
    let stranger = Address::generate(&w.env);
    let sign_as = |who: &Address, function: &str| {
        w.env.mock_auths(&[MockAuth {
            address: who,
            invoke: &MockAuthInvoke {
                contract: &w.contract,
                fn_name: function,
                args: (id,).into_val(&w.env),
                sub_invokes: &[],
            },
        }]);
    };

    for who in [&w.candidate, &stranger] {
        sign_as(who, "withdraw");
        assert!(w.client().try_withdraw(&id).is_err());
    }
    w.at(START + WEEK);
    for who in [&w.employer, &stranger] {
        sign_as(who, "claim");
        assert!(w.client().try_claim(&id).is_err());
        sign_as(who, "back_out");
        assert!(w.client().try_back_out(&id).is_err());
    }
    w.assert_locked();
}

#[test]
fn a_closed_offer_stays_closed() {
    let w = World::new();
    let id = w.accepted();
    w.client().withdraw(&id);
    w.at(START + WEEK);

    fails(w.client().try_withdraw(&id), Error::WrongStatus);
    fails(w.client().try_claim(&id), Error::WrongStatus);
    fails(w.client().try_back_out(&id), Error::WrongStatus);
    fails(w.client().try_close(&id), Error::WrongStatus);
    fails(
        w.client().try_confirm_start(&id, &w.employer),
        Error::WrongStatus,
    );
    fails(
        w.client()
            .try_propose_start(&id, &w.employer, &(START + 5 * WEEK)),
        Error::WrongStatus,
    );
    w.assert_paid_out(FEE);
}

// Many offers in one contract.

#[test]
fn one_offers_money_never_pays_another() {
    let w = World::new();
    let first = w.accepted();
    let second = w.accepted();
    assert_eq!((first, second), (1, 2));
    assert_eq!(w.client().terms().locked, 2 * FEE);

    w.client().withdraw(&first);

    assert_eq!(w.balance(&w.contract), FEE);
    assert_eq!(w.client().terms().locked, FEE);
    assert_eq!(w.status(second), Status::Accepted);
}

#[test]
fn offers_can_be_read_a_page_at_a_time() {
    let w = World::new();
    for _ in 0..3 {
        w.post();
    }

    let ids = |from, limit| {
        let mut ids = std::vec::Vec::new();
        for offer in w.client().page(&from, &limit).iter() {
            ids.push(offer.id);
        }
        ids
    };
    assert_eq!(ids(0, 10), [1, 2, 3]);
    assert_eq!(ids(2, 1), [2]);
    assert_eq!(ids(4, 10), [0u32; 0]);
    fails(w.client().try_get(&4), Error::NoSuchOffer);
}

#[test]
fn a_demo_contract_runs_on_a_shorter_week() {
    let w = World::with_week(60);
    let id = w.accepted();
    assert_eq!(w.client().terms().week, 60);

    w.at(START + 59);
    fails(w.client().try_claim(&id), Error::TooEarly);
    w.at(START + 60);
    w.client().claim(&id);
    w.assert_paid_out(FEE);
}

// Storage lifetimes.

fn offer_ttl(w: &World, id: u32) -> u32 {
    w.env.as_contract(&w.contract, || {
        w.env.storage().persistent().get_ttl(&Key::Offer(id))
    })
}

#[test]
fn an_offer_is_kept_for_at_least_120_days() {
    let w = World::new();
    let id = w.post();

    assert!(offer_ttl(&w, id) >= KEEP_LEDGERS);
}

#[test]
fn a_far_off_start_date_is_kept_as_long_as_the_network_allows() {
    let w = World::new();
    let id = w.client().post(
        &w.employer,
        &w.candidate,
        &w.hash(),
        &FEE,
        &(NOW + 300 * 24 * 60 * 60),
        &ACCEPT_BY,
    );

    assert_eq!(offer_ttl(&w, id), MAX_TTL - 1);
}

#[test]
fn anyone_can_keep_an_offer_alive() {
    let w = World::new();
    let id = w.post();
    w.env
        .ledger()
        .with_mut(|l| l.sequence_number += 30 * DAY_LEDGERS);
    let before = offer_ttl(&w, id);

    w.client().bump(&id);

    assert!(offer_ttl(&w, id) > before);
    assert_eq!(w.env.auths().len(), 0);
}
