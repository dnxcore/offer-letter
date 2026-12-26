//! Offer Letter: an employer locks a break fee with a job offer.
//!
//! Who gets the fee, once the candidate has accepted:
//!
//! | what happens | candidate | employer |
//! | --- | --- | --- |
//! | the employer withdraws | paid, in that transaction | |
//! | both confirm the start | | refunded |
//! | the employer says nothing for a week past the start date | may claim | |
//! | the candidate backs out | | refunded |
//! | the two sides disagree about the start | locked until one gives way or both agree a split | |
//!
//! The contract cannot tell whether anyone actually turned up to work. It only counts signatures
//! and time.
#![no_std]

mod events;
mod types;

#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contractimpl, contracttype, panic_with_error, token, Address, BytesN, Env, Symbol,
    Vec,
};

pub use events::{Posted, Updated};
pub use types::{Error, Offer, Status, Terms};

/// How long an unused claim stays open before the fee can go back to the employer, in weeks.
pub const CLAIM_WEEKS: u64 = 12;
/// The furthest ahead a start date can be, in seconds.
pub const MAX_AHEAD: u64 = 365 * 24 * 60 * 60;
/// The most offers one `page` call returns.
pub const PAGE_LIMIT: u32 = 40;

const DAY_LEDGERS: u32 = 17_280;
/// Storage is kept alive for at least this long after anything touches it.
const KEEP_LEDGERS: u32 = 120 * DAY_LEDGERS;
const LEDGER_SECONDS: u64 = 5;
const SPARE_SECONDS: u64 = 30 * 24 * 60 * 60;

#[contracttype]
enum Key {
    Terms,
    Offer(u32),
}

#[contract]
pub struct OfferLetter;

#[contractimpl]
impl OfferLetter {
    /// `token` must be a Stellar Asset Contract. `week` is the length of a week in seconds.
    pub fn __constructor(env: Env, token: Address, week: u64) {
        if week == 0 {
            panic_with_error!(&env, Error::BadDates);
        }
        let terms = Terms {
            token,
            week,
            locked: 0,
            count: 0,
        };
        env.storage().instance().set(&Key::Terms, &terms);
        keep_instance(&env, KEEP_LEDGERS);
    }

    /// The employer posts an offer and locks the fee. Returns the offer's id.
    pub fn post(
        env: Env,
        employer: Address,
        candidate: Address,
        letter_hash: BytesN<32>,
        fee: i128,
        start: u64,
        accept_by: u64,
    ) -> u32 {
        employer.require_auth();
        let now = env.ledger().timestamp();
        if fee <= 0 {
            panic_with_error!(&env, Error::BadFee);
        }
        if employer == candidate {
            panic_with_error!(&env, Error::SamePerson);
        }
        if !start_in_range(now, start) || accept_by <= now || accept_by > start {
            panic_with_error!(&env, Error::BadDates);
        }

        let mut terms = read_terms(&env);
        terms.count += 1;
        terms.locked += fee;
        env.storage().instance().set(&Key::Terms, &terms);

        let offer = Offer {
            id: terms.count,
            employer: employer.clone(),
            candidate: candidate.clone(),
            letter_hash: letter_hash.clone(),
            fee,
            start,
            accept_by,
            status: Status::Offered,
            employer_confirmed: false,
            candidate_confirmed: false,
            start_asked_by: None,
            start_asked: 0,
            split_asked_by: None,
            split_asked: 0,
            paid_to_candidate: 0,
        };
        save(&env, &offer);

        token::Client::new(&env, &terms.token).transfer(
            &employer,
            env.current_contract_address(),
            &fee,
        );
        Posted {
            id: offer.id,
            candidate,
            employer,
            letter_hash,
            fee,
            start,
            accept_by,
        }
        .publish(&env);
        offer.id
    }

    /// The candidate accepts. They sign for the letter hash and start date they were shown, so
    /// neither can be swapped underneath them. Also opens the candidate's trustline for the token,
    /// so that a later payment to them cannot fail for lack of one.
    pub fn accept(env: Env, id: u32, letter_hash: BytesN<32>, start: u64) {
        let mut offer = load(&env, id);
        offer.candidate.require_auth();
        require_status(&env, &offer, &[Status::Offered]);
        if env.ledger().timestamp() >= offer.accept_by {
            panic_with_error!(&env, Error::TooLateToAccept);
        }
        if offer.letter_hash != letter_hash || offer.start != start {
            panic_with_error!(&env, Error::TermsChanged);
        }
        token::StellarAssetClient::new(&env, &read_terms(&env).token).trust(&offer.candidate);
        offer.status = Status::Accepted;
        record(&env, &offer, "accept");
    }

    /// The candidate turns down an offer they have not accepted. The fee goes back.
    pub fn decline(env: Env, id: u32) {
        let offer = load(&env, id);
        offer.candidate.require_auth();
        require_status(&env, &offer, &[Status::Offered]);
        finish(&env, offer, Status::Declined, 0, "decline");
    }

    /// The employer takes back an offer nobody has accepted. Nothing is paid to the candidate.
    pub fn cancel(env: Env, id: u32) {
        let offer = load(&env, id);
        offer.employer.require_auth();
        require_status(&env, &offer, &[Status::Offered]);
        finish(&env, offer, Status::Cancelled, 0, "cancel");
    }

    /// After the accept-by time, anyone can send the fee of an unaccepted offer back.
    pub fn expire(env: Env, id: u32) {
        let offer = load(&env, id);
        require_status(&env, &offer, &[Status::Offered]);
        if env.ledger().timestamp() < offer.accept_by {
            panic_with_error!(&env, Error::TooEarly);
        }
        finish(&env, offer, Status::Expired, 0, "expire");
    }

    /// The employer withdraws an accepted offer. The candidate is paid in this transaction.
    pub fn withdraw(env: Env, id: u32) {
        let offer = load(&env, id);
        offer.employer.require_auth();
        require_status(&env, &offer, &[Status::Accepted, Status::Disputed]);
        let fee = offer.fee;
        finish(&env, offer, Status::Withdrawn, fee, "withdraw");
    }

    /// The candidate pulls out after accepting. The fee goes back to the employer.
    pub fn back_out(env: Env, id: u32) {
        let offer = load(&env, id);
        offer.candidate.require_auth();
        require_status(&env, &offer, &[Status::Accepted, Status::Disputed]);
        finish(&env, offer, Status::BackedOut, 0, "back_out");
    }

    /// From the start date, each side says the job started. When both have, the fee goes back.
    ///
    /// The employer has one week to speak. After that only a reply to the candidate's own
    /// confirmation counts, so a late "they started" cannot shut off a claim that has opened.
    pub fn confirm_start(env: Env, id: u32, by: Address) {
        by.require_auth();
        let mut offer = load(&env, id);
        require_party(&env, &offer, &by);
        require_status(&env, &offer, &[Status::Accepted, Status::Disputed]);
        let now = env.ledger().timestamp();
        if now < offer.start {
            panic_with_error!(&env, Error::TooEarly);
        }
        if by == offer.employer {
            if now >= claim_opens(&offer, read_terms(&env).week) && !offer.candidate_confirmed {
                panic_with_error!(&env, Error::TooLate);
            }
            offer.employer_confirmed = true;
        } else {
            offer.candidate_confirmed = true;
        }
        if offer.employer_confirmed && offer.candidate_confirmed {
            finish(&env, offer, Status::Started, 0, "confirm_start");
        } else {
            record(&env, &offer, "confirm_start");
        }
    }

    /// The employer says the candidate never turned up. Allowed only in the week after the start
    /// date. The contract cannot check this; it just stops the silence rule and keeps the money
    /// where it is.
    pub fn report_no_show(env: Env, id: u32) {
        let mut offer = load(&env, id);
        offer.employer.require_auth();
        require_status(&env, &offer, &[Status::Accepted]);
        let now = env.ledger().timestamp();
        if now < offer.start {
            panic_with_error!(&env, Error::TooEarly);
        }
        if now >= claim_opens(&offer, read_terms(&env).week) {
            panic_with_error!(&env, Error::TooLate);
        }
        offer.employer_confirmed = false;
        offer.status = Status::Disputed;
        record(&env, &offer, "report_no_show");
    }

    /// The candidate says the employer's "they started" is false. Allowed until a week after the
    /// claim would have opened.
    pub fn deny_start(env: Env, id: u32) {
        let mut offer = load(&env, id);
        offer.candidate.require_auth();
        require_status(&env, &offer, &[Status::Accepted]);
        if !offer.employer_confirmed || offer.candidate_confirmed {
            panic_with_error!(&env, Error::WrongStatus);
        }
        let week = read_terms(&env).week;
        if env.ledger().timestamp() >= claim_opens(&offer, week) + week {
            panic_with_error!(&env, Error::TooLate);
        }
        offer.status = Status::Disputed;
        record(&env, &offer, "deny_start");
    }

    /// A week past the start date with no word from the employer: the candidate takes the fee.
    pub fn claim(env: Env, id: u32) {
        let offer = load(&env, id);
        offer.candidate.require_auth();
        require_status(&env, &offer, &[Status::Accepted]);
        if env.ledger().timestamp() < claim_opens(&offer, read_terms(&env).week) {
            panic_with_error!(&env, Error::TooEarly);
        }
        if offer.employer_confirmed || offer.candidate_confirmed {
            panic_with_error!(&env, Error::NotSilent);
        }
        let fee = offer.fee;
        finish(&env, offer, Status::Claimed, fee, "claim");
    }

    /// Returns a fee that one side's silence has left behind. Anyone can call it.
    ///
    /// - The candidate confirmed and the employer didn't: a week after the start date.
    /// - The employer confirmed and the candidate neither agreed nor objected: two weeks after.
    /// - Nobody said anything and the candidate never claimed: thirteen weeks after.
    pub fn close(env: Env, id: u32) {
        let offer = load(&env, id);
        require_status(&env, &offer, &[Status::Accepted]);
        let week = read_terms(&env).week;
        let opens = claim_opens(&offer, week);
        let (from, status) = if offer.candidate_confirmed {
            (opens, Status::Started)
        } else if offer.employer_confirmed {
            (opens + week, Status::Started)
        } else {
            (opens + CLAIM_WEEKS * week, Status::Lapsed)
        };
        if env.ledger().timestamp() < from {
            panic_with_error!(&env, Error::TooEarly);
        }
        finish(&env, offer, status, 0, "close");
    }

    /// Ask to move the start date, or agree to the other side's request by naming the same date.
    /// Agreeing resets both confirmations and ends any dispute.
    pub fn propose_start(env: Env, id: u32, by: Address, start: u64) {
        by.require_auth();
        let mut offer = load(&env, id);
        require_party(&env, &offer, &by);
        require_status(&env, &offer, &[Status::Accepted, Status::Disputed]);
        if start == offer.start || !start_in_range(env.ledger().timestamp(), start) {
            panic_with_error!(&env, Error::BadDates);
        }
        let agreed =
            offer.start_asked_by.as_ref().is_some_and(|a| *a != by) && offer.start_asked == start;
        if agreed {
            offer.start = start;
            offer.status = Status::Accepted;
            offer.employer_confirmed = false;
            offer.candidate_confirmed = false;
            clear_requests(&mut offer);
        } else {
            offer.start_asked_by = Some(by);
            offer.start_asked = start;
        }
        record(&env, &offer, "propose_start");
    }

    /// On a disputed offer, name how much of the fee the candidate should get. When both sides
    /// name the same amount, the fee is split that way.
    pub fn propose_split(env: Env, id: u32, by: Address, to_candidate: i128) {
        by.require_auth();
        let mut offer = load(&env, id);
        require_party(&env, &offer, &by);
        require_status(&env, &offer, &[Status::Disputed]);
        if to_candidate < 0 || to_candidate > offer.fee {
            panic_with_error!(&env, Error::BadSplit);
        }
        let agreed = offer.split_asked_by.as_ref().is_some_and(|a| *a != by)
            && offer.split_asked == to_candidate;
        if agreed {
            finish(&env, offer, Status::Settled, to_candidate, "propose_split");
        } else {
            offer.split_asked_by = Some(by);
            offer.split_asked = to_candidate;
            record(&env, &offer, "propose_split");
        }
    }

    /// Anyone can pay to keep an offer's storage alive for longer.
    pub fn bump(env: Env, id: u32) {
        let offer = load(&env, id);
        keep(&env, &offer);
    }

    pub fn get(env: Env, id: u32) -> Offer {
        load(&env, id)
    }

    /// Offers with ids from `from` upward, at most `PAGE_LIMIT` of them.
    pub fn page(env: Env, from: u32, limit: u32) -> Vec<Offer> {
        let count = read_terms(&env).count;
        let mut offers = Vec::new(&env);
        let mut id = from.max(1);
        while id <= count && offers.len() < limit.min(PAGE_LIMIT) {
            offers.push_back(load(&env, id));
            id += 1;
        }
        offers
    }

    pub fn terms(env: Env) -> Terms {
        read_terms(&env)
    }
}

fn start_in_range(now: u64, start: u64) -> bool {
    start > now && start <= now + MAX_AHEAD
}

/// The moment a silent employer's fee becomes claimable.
fn claim_opens(offer: &Offer, week: u64) -> u64 {
    offer.start.saturating_add(week)
}

fn read_terms(env: &Env) -> Terms {
    env.storage()
        .instance()
        .get(&Key::Terms)
        .unwrap_or_else(|| panic_with_error!(env, Error::NoSuchOffer))
}

fn load(env: &Env, id: u32) -> Offer {
    env.storage()
        .persistent()
        .get(&Key::Offer(id))
        .unwrap_or_else(|| panic_with_error!(env, Error::NoSuchOffer))
}

fn save(env: &Env, offer: &Offer) {
    env.storage().persistent().set(&Key::Offer(offer.id), offer);
    keep(env, offer);
}

/// Keeps the offer, the contract and its code alive: 120 days at least, and past the last date on
/// which this offer can still move, as far as the network allows.
fn keep(env: &Env, offer: &Offer) {
    let week = read_terms(env).week;
    let last_move = offer
        .start
        .saturating_add(week.saturating_mul(CLAIM_WEEKS + 1));
    let seconds = last_move
        .saturating_sub(env.ledger().timestamp())
        .saturating_add(SPARE_SECONDS);
    let ledgers = u32::try_from(seconds / LEDGER_SECONDS).unwrap_or(u32::MAX);
    let extend_to = ledgers.max(KEEP_LEDGERS).min(env.storage().max_ttl());
    env.storage().persistent().extend_ttl(
        &Key::Offer(offer.id),
        extend_to.saturating_sub(DAY_LEDGERS),
        extend_to,
    );
    keep_instance(env, extend_to);
}

fn keep_instance(env: &Env, extend_to: u32) {
    let extend_to = extend_to.min(env.storage().max_ttl());
    env.storage()
        .instance()
        .extend_ttl(extend_to.saturating_sub(DAY_LEDGERS), extend_to);
}

fn require_status(env: &Env, offer: &Offer, allowed: &[Status]) {
    if !allowed.contains(&offer.status) {
        panic_with_error!(env, Error::WrongStatus);
    }
}

fn require_party(env: &Env, offer: &Offer, who: &Address) {
    if *who != offer.employer && *who != offer.candidate {
        panic_with_error!(env, Error::NotAParty);
    }
}

fn clear_requests(offer: &mut Offer) {
    offer.start_asked_by = None;
    offer.start_asked = 0;
    offer.split_asked_by = None;
    offer.split_asked = 0;
}

/// Saves a change that leaves the fee where it is.
fn record(env: &Env, offer: &Offer, action: &str) {
    save(env, offer);
    publish(env, offer, action, 0, 0);
}

/// Closes an offer and pays the fee out: `to_candidate` to the candidate, the rest to the employer.
fn finish(env: &Env, mut offer: Offer, status: Status, to_candidate: i128, action: &str) {
    let to_employer = offer.fee - to_candidate;
    offer.status = status;
    offer.paid_to_candidate = to_candidate;
    clear_requests(&mut offer);

    let mut terms = read_terms(env);
    terms.locked -= offer.fee;
    env.storage().instance().set(&Key::Terms, &terms);
    save(env, &offer);

    let token = token::Client::new(env, &terms.token);
    let here = env.current_contract_address();
    if to_candidate > 0 {
        token.transfer(&here, &offer.candidate, &to_candidate);
    }
    if to_employer > 0 {
        token.transfer(&here, &offer.employer, &to_employer);
    }
    publish(env, &offer, action, to_candidate, to_employer);
}

fn publish(env: &Env, offer: &Offer, action: &str, to_candidate: i128, to_employer: i128) {
    Updated {
        id: offer.id,
        action: Symbol::new(env, action),
        status: offer.status,
        to_candidate,
        to_employer,
    }
    .publish(env);
}
