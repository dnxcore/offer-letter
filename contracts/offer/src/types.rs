use soroban_sdk::{contracterror, contracttype, Address, BytesN};

/// Where an offer stands. Everything from `Withdrawn` down is final: the fee has left the contract.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    /// Posted and funded, not yet accepted.
    Offered = 0,
    /// Accepted by the candidate. The fee is now promised to them if the employer withdraws.
    Accepted = 1,
    /// One side says the start happened and the other says it didn't. The fee stays locked until
    /// one side gives way or both agree a split.
    Disputed = 2,
    /// The employer withdrew an accepted offer. The candidate was paid.
    Withdrawn = 3,
    /// The employer stayed silent for a week past the start date. The candidate claimed.
    Claimed = 4,
    /// The job started. The fee went back to the employer.
    Started = 5,
    /// Both agreed to split a disputed fee.
    Settled = 6,
    /// The employer cancelled before the candidate accepted.
    Cancelled = 7,
    /// The candidate turned the offer down.
    Declined = 8,
    /// Nobody accepted in time.
    Expired = 9,
    /// The candidate accepted, then pulled out.
    BackedOut = 10,
    /// The claim was open for twelve weeks and never used.
    Lapsed = 11,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Offer {
    pub id: u32,
    pub employer: Address,
    pub candidate: Address,
    /// SHA-256 of the offer letter file. The letter itself never reaches the chain.
    pub letter_hash: BytesN<32>,
    /// The break fee, in the token's smallest unit.
    pub fee: i128,
    /// Start date, Unix seconds.
    pub start: u64,
    /// The candidate must accept before this time.
    pub accept_by: u64,
    pub status: Status,
    pub employer_confirmed: bool,
    pub candidate_confirmed: bool,
    /// Who has asked to move the start date, if anyone. The request does nothing until the other
    /// side asks for the same date.
    pub start_asked_by: Option<Address>,
    /// The date asked for. Zero when nobody has asked.
    pub start_asked: u64,
    /// Who has named a split of a disputed fee, if anyone. It does nothing until the other side
    /// names the same amount.
    pub split_asked_by: Option<Address>,
    /// The candidate's share in that split. Zero when nobody has asked.
    pub split_asked: i128,
    /// What the candidate has been paid. Zero until the offer closes.
    pub paid_to_candidate: i128,
}

/// What every offer in this contract shares.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Terms {
    /// A Stellar Asset Contract, such as USDC.
    pub token: Address,
    /// Length of "a week" in seconds: 604800, or shorter on a demo contract.
    pub week: u64,
    /// Fees of all open offers. The contract's token balance is never below this.
    pub locked: i128,
    /// Number of offers posted. Ids run from 1 to this.
    pub count: u32,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    NoSuchOffer = 1,
    /// The fee must be above zero.
    BadFee = 2,
    /// The start date must be in the future and at most a year away, and the accept-by time must
    /// fall between now and the start date.
    BadDates = 3,
    /// The employer and the candidate must be two different addresses.
    SamePerson = 4,
    /// The offer is not in a state that allows this.
    WrongStatus = 5,
    /// The time to accept has passed.
    TooLateToAccept = 6,
    /// The letter hash or start date the candidate signed for is not what is posted.
    TermsChanged = 7,
    /// The time for this has not come yet.
    TooEarly = 8,
    /// The time for this has passed.
    TooLate = 9,
    /// Only the employer or the candidate of this offer may do this.
    NotAParty = 10,
    /// A side already confirmed the start, so the silence rule does not apply.
    NotSilent = 11,
    /// The split must be between zero and the fee.
    BadSplit = 12,
}
