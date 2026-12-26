# The contract

One contract holds every offer. It has one token (a Stellar Asset Contract, such as USDC) and one
fixed "week", both set when it is deployed. It has no admin, no upgrade function and no fee.

Source: [`contracts/offer/src/lib.rs`](../contracts/offer/src/lib.rs).

## An offer's life

```
              post (fee locked)
                    │
                 Offered ── cancel / decline / expire ──▶ fee to employer
                    │ accept
                 Accepted ── withdraw ────────────────▶ fee to candidate
                    │       ── back_out ──────────────▶ fee to employer
                    │       ── both confirm_start ────▶ fee to employer
                    │       ── claim (silence) ───────▶ fee to candidate
                    │       ── close (see below) ─────▶ fee to employer
                    │ report_no_show / deny_start
                 Disputed ── withdraw ────────────────▶ fee to candidate
                             back_out, both confirm ──▶ fee to employer
                             matching propose_split ──▶ both
                             matching propose_start ──▶ Accepted again
```

## Who can call what, and when

`start` is the offer's start date and `week` is the contract's week. All times are ledger time.

| Function | Signed by | Allowed when | Effect |
| --- | --- | --- | --- |
| `post` | employer | start in the future and at most a year off; accept-by between now and start | locks the fee |
| `accept` | candidate | Offered, before accept-by | promises the fee; opens the candidate's trustline |
| `decline` | candidate | Offered | refund |
| `cancel` | employer | Offered | refund |
| `expire` | anyone | Offered, from accept-by | refund |
| `withdraw` | employer | Accepted or Disputed | pays the candidate |
| `back_out` | candidate | Accepted or Disputed | refund |
| `confirm_start` | either side | from `start`; the employer alone only before `start + week` | refunds once both have |
| `report_no_show` | employer | Accepted, from `start` until `start + week` | Disputed |
| `deny_start` | candidate | employer confirmed, before `start + 2 weeks` | Disputed |
| `claim` | candidate | Accepted, nobody confirmed, from `start + week` | pays the candidate |
| `close` | anyone | see below | refund |
| `propose_start` | either side | Accepted or Disputed | moves the date once both name it |
| `propose_split` | either side | Disputed | splits once both name the same amount |
| `bump` | anyone | any time | extends the offer's storage |
| `get`, `page`, `terms` | nobody | any time | reads |

`close` exists so that one side's silence cannot strand money:

| State at the time | `close` allowed from |
| --- | --- |
| candidate confirmed, employer silent | `start + week` |
| employer confirmed, candidate neither confirmed nor denied | `start + 2 weeks` |
| nobody said anything and the candidate never claimed | `start + 13 weeks` |

A disputed offer has no `close`. It stays locked until one side gives way or both agree.

## If you know Solidity

| Here | In Solidity terms |
| --- | --- |
| `who.require_auth()` | `require(msg.sender == who)`, except that any account named in a call can sign for it |
| `__constructor(token, week)` | `constructor`; the two values are never written again |
| `env.storage().persistent()` | a `mapping(uint => Offer)`, except each entry has a lifetime that must be extended |
| `env.storage().instance()` | contract-level state variables |
| `token::Client::transfer` | `IERC20.transfer`; the employer's one signature also covers the transfer out of their account, so there is no `approve` step |
| `StellarAssetClient::trust` | no equivalent: a Stellar account must opt in to a token before it can receive it |
| `panic_with_error!` | `revert` with a custom error |
| `#[contractevent]` | `event` |

Soroban does not allow re-entry by default. The contract still writes the new state before it moves
any money.

## Storage lifetimes

Every write extends the offer, the contract instance and its code to at least 120 days, and further
if the offer can still move after that: up to `start + 13 weeks` plus a month, capped by the
network's longest lifetime (about 180 days on testnet). An offer posted very far ahead can outlive
one extension. `bump` extends it, and an archived entry can be restored by whoever next uses it, so
it is not lost.

## Money invariant

`terms().locked` is the sum of the fees of all open offers. It goes up on `post` and down by the
whole fee when an offer closes, and the contract's token balance is never below it. The offer page
and `npm run verify` both check this against the network.
