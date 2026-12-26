#![cfg(test)]

use super::*;
use soroban_sdk::{testutils::Address as _, token, Address, Env};

#[test]
fn drips_the_test_dollar_to_whoever_signs() {
    let env = Env::default();
    env.mock_all_auths();
    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let faucet = env.register(Faucet, (sac.address(),));
    token::StellarAssetClient::new(&env, &sac.address()).set_admin(&faucet);

    let someone = Address::generate(&env);
    FaucetClient::new(&env, &faucet).drip(&someone);
    FaucetClient::new(&env, &faucet).drip(&someone);

    assert_eq!(
        token::Client::new(&env, &sac.address()).balance(&someone),
        2 * DRIP
    );
}

#[test]
#[should_panic]
fn needs_the_receivers_signature() {
    let env = Env::default();
    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let faucet = env.register(Faucet, (sac.address(),));

    FaucetClient::new(&env, &faucet).drip(&Address::generate(&env));
}
