//! Test money for trying Offer Letter. It mints a test dollar that is worth nothing and exists
//! only on testnet. A real deployment would use USDC and have no faucet.
//!
//! The faucet must be the admin of the test dollar's Stellar Asset Contract.
#![no_std]

#[cfg(test)]
mod test;

use soroban_sdk::{contract, contractimpl, contracttype, token, Address, Env};

/// What one call hands out: 5,000 test dollars (7 decimals).
pub const DRIP: i128 = 5_000 * 10_000_000;

const DAY_LEDGERS: u32 = 17_280;
const KEEP_LEDGERS: u32 = 120 * DAY_LEDGERS;

#[contracttype]
enum Key {
    Dollar,
}

#[contract]
pub struct Faucet;

#[contractimpl]
impl Faucet {
    pub fn __constructor(env: Env, dollar: Address) {
        env.storage().instance().set(&Key::Dollar, &dollar);
        keep(&env);
    }

    /// Gives `to` a trustline for the test dollar and 5,000 of it, with one signature.
    pub fn drip(env: Env, to: Address) {
        to.require_auth();
        keep(&env);
        let dollar: Address = env
            .storage()
            .instance()
            .get(&Key::Dollar)
            .expect("set by the constructor");
        let admin = token::StellarAssetClient::new(&env, &dollar);
        admin.trust(&to);
        admin.mint(&to, &DRIP);
    }
}

fn keep(env: &Env) {
    let extend_to = KEEP_LEDGERS.min(env.storage().max_ttl());
    env.storage()
        .instance()
        .extend_ttl(extend_to.saturating_sub(DAY_LEDGERS), extend_to);
}
