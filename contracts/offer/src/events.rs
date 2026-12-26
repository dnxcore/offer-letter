use soroban_sdk::{contractevent, Address, BytesN, Symbol};

use crate::types::Status;

/// An offer was posted and its fee locked.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Posted {
    #[topic]
    pub id: u32,
    #[topic]
    pub candidate: Address,
    pub employer: Address,
    pub letter_hash: BytesN<32>,
    pub fee: i128,
    pub start: u64,
    pub accept_by: u64,
}

/// Something happened to an offer. `action` is the name of the function that was called.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Updated {
    #[topic]
    pub id: u32,
    pub action: Symbol,
    pub status: Status,
    pub to_candidate: i128,
    pub to_employer: i128,
}
