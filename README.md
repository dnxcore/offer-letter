https://github.com/user-attachments/assets/5678926b-e8c6-4d74-947d-3c598118f41d

# Offer Letter

[![CI](https://github.com/dnxcore/offer-letter/actions/workflows/ci.yml/badge.svg)](https://github.com/dnxcore/offer-letter/actions/workflows/ci.yml)

**A job offer that pays you if the employer withdraws it.** The employer locks a small break fee with
the offer. Withdrawing pays the candidate in that same transaction. A normal start returns the fee.
The candidate can see the money on chain before resigning.

Built for Stellar Hacks: Full Orbit. Testnet only, test money only.

![An accepted offer: $2,000 locked if withdrawn, candidate's balance $0, and the on-chain checks](docs/offer-locked.png)

After the employer presses **Withdraw offer**:

![The same card: withdrawn, the candidate was paid, balance $2,000](docs/offer-withdrawn.png)

## The problem

Neha resigns, turns down two other offers, and a week before the start date gets a one-line email: the
role is cancelled. The job never began, so there may be no notice pay. (Neha is an example, not a real
user.)

Offer Letter is for a candidate who has to give something up to say yes, and for an employer who wants
that yes enough to put money behind the offer. It sits beside an employment contract. **It does not
replace one**, and it is not legal advice.

## What it does

The candidate has accepted, and then:

| What happens | Candidate | Employer |
| --- | --- | --- |
| The employer withdraws | paid at once | |
| Both confirm the job started | | refunded |
| The employer says nothing for a week past the start date | can claim | |
| The candidate backs out | | refunded |
| The two disagree about whether the job started | locked until one gives way, or both agree a split | |

- **Employer view:** make a test account or connect Freighter, post an offer (letter, fee, start date),
  follow it, withdraw, confirm or report a no-show.
- **Candidate view:** get an address to give the employer, see offers made to you, accept, claim.
- **Offer page:** anyone with the link can see, read from the network, that the contract holds the
  money and runs this code. The candidate pastes or picks their letter to check it matches the posted
  fingerprint, and can accept only when it does.
- **No money is left behind by accident.** An unaccepted offer can be cancelled or expires. A start
  date moves only when both agree. If one side goes quiet, anyone can close the offer after a set time
  ([the rules](docs/contract.md)).

Only the letter's SHA-256 goes on chain. The letter and the name in it stay with the two people.

## Run it

You need Node 22.18 or later and an internet connection. No wallet, account, API key or payment.

```bash
git clone https://github.com/dnxcore/offer-letter && cd offer-letter
npm run demo
```

Your browser opens. Press **Offer starting Monday**: it makes two test accounts in your browser and
posts a real offer on testnet, in about 20 seconds.

1. Under *Is your letter the one that was posted?* press **Paste the copy this browser wrote**. It
   matches. Change a character and it does not.
2. Under *As the candidate* press **Accept**.
3. Under *As the employer* press **Withdraw offer**, then confirm. The card turns green and the
   candidate's balance goes from $0 to $2,000.

For the other endings press **Offer starting in 3 minutes (demo clock)** on the start page and accept:

- **Started:** after the start time, confirm as the employer and as the candidate. The fee goes back.
- **Silence:** do nothing for one "week" (a minute) after the start time, then claim as the candidate.
- **Dispute:** after the start time, report a no-show as the employer, then agree a split.

**Demo time is compressed there.** On the demo contract a "week" lasts 60 seconds, and every page that
uses it says so. The real contract, which the *Monday* offer and the *New offer* form use unless you
choose otherwise, counts seven days, and the contract tests run against seven days.

## On testnet

`npm run verify` checks everything below against the network and needs no key.

| What | Id |
| --- | --- |
| Offer contract, **real week** (7 days) | [`CBTEGALAPYOCWUSXJHP4QMCLMWLNOVS22MIBFW7NMKHV5AH6GWHAUVKC`](https://stellar.expert/explorer/testnet/contract/CBTEGALAPYOCWUSXJHP4QMCLMWLNOVS22MIBFW7NMKHV5AH6GWHAUVKC) |
| Offer contract, demo clock (1 "week" = 60 s) | [`CAGAXRGV5HEEARX7QMEXXHXSSXGWAFPE523TVP3FSMLAGT6K4Q5MSGGA`](https://stellar.expert/explorer/testnet/contract/CAGAXRGV5HEEARX7QMEXXHXSSXGWAFPE523TVP3FSMLAGT6K4Q5MSGGA) |
| Test dollar (TESTUSD) | [`CC4RWPIPQTLBZYOYG3BG7F7OBRNXO2AYD4AEYEPFMAGEXIHAFTLGOZ4J`](https://stellar.expert/explorer/testnet/contract/CC4RWPIPQTLBZYOYG3BG7F7OBRNXO2AYD4AEYEPFMAGEXIHAFTLGOZ4J) |
| Test dollar faucet | [`CDBVAKOEYHBCJREQDQEBXVZRMX6HV6577MVUFJC5NX3AY2XLGXBIQRUN`](https://stellar.expert/explorer/testnet/contract/CDBVAKOEYHBCJREQDQEBXVZRMX6HV6577MVUFJC5NX3AY2XLGXBIQRUN) |
| Code hash of both offer contracts | `c335d3efde376ce60cbd56f2eacb8056084de9eff1ca54f05869ade5c41b50d6` |

| What happened | Step | Transaction |
| --- | --- | --- |
| **Withdrawn: the candidate is paid at once** (real week, offer 1) | Post the offer and lock $2,000 | [`d8953409`](https://stellar.expert/explorer/testnet/tx/d8953409957d10b4d2421add85c76d1854ba3120fabcaf7d1241865e95d013e8) |
|  | Candidate accepts | [`98f7de4a`](https://stellar.expert/explorer/testnet/tx/98f7de4a6b7bc10c4a91faa7fc3e6b8f81e8d9802b296dd9b80c131054ec0f71) |
|  | Employer withdraws; $2,000 reaches the candidate | [`1573d53d`](https://stellar.expert/explorer/testnet/tx/1573d53d8c8f36b95bdc95deea481575b6e8136db0c05f8fea593479ab4e88fc) |
| **Started: both confirm and the fee goes back** (demo clock, offer 1) | Post the offer and lock $2,000 | [`a3d24452`](https://stellar.expert/explorer/testnet/tx/a3d24452d28535256baffe870146d5f2c2b5af79b17010d9b6984a9af1f7fee6) |
|  | Candidate accepts | [`3c9296d6`](https://stellar.expert/explorer/testnet/tx/3c9296d68ff8b352e8f002d1d16f26174a25490062c1d2968ad1d5eb4f567b10) |
|  | Employer confirms the start | [`5037cb10`](https://stellar.expert/explorer/testnet/tx/5037cb10ab536e08e5e405e5afa8cf97088cac085f8253c848c2e88581b1b4c0) |
|  | Candidate confirms; $2,000 returns to the employer | [`4a39b7ee`](https://stellar.expert/explorer/testnet/tx/4a39b7eeb61f412a028ca54cb608e1cae19d4c478ca21536dd9080d3610be2b9) |
| **Silent employer: the candidate claims (demo week)** (demo clock, offer 2) | Post the offer and lock $2,000 | [`c3d9090e`](https://stellar.expert/explorer/testnet/tx/c3d9090eb676285fc1f4230547da6e8738600c6c0d9c64751985eeda9e6d439f) |
|  | Candidate accepts | [`6f3da9db`](https://stellar.expert/explorer/testnet/tx/6f3da9db4e6af69f932a970886f09ab65e7fac279ceef8318167e8031498853d) |
|  | A “week” of silence later, the candidate claims $2,000 | [`87da98fd`](https://stellar.expert/explorer/testnet/tx/87da98fd04acd72c76e78b197db12de6e4f2185008663e2fb13d81d8020f1486) |
| **Disputed start, then a split both agree** (demo clock, offer 3) | Post the offer and lock $2,000 | [`197b1e15`](https://stellar.expert/explorer/testnet/tx/197b1e15b45650306d72e81d374e71ed5def96ba4162e3a576feb86bad84b106) |
|  | Candidate accepts | [`340c1e82`](https://stellar.expert/explorer/testnet/tx/340c1e829b7a709d27dd531487d3b486ab163daa6b96d547687edf4a1ac1c650) |
|  | Employer reports a no-show; the money stays locked | [`f8c29b99`](https://stellar.expert/explorer/testnet/tx/f8c29b99a10474c567679407acf905cb62d9b04c7c831db118c42df29f15092e) |
|  | Candidate proposes half each | [`6d3e1d59`](https://stellar.expert/explorer/testnet/tx/6d3e1d59f0aa387b097be00a0aabcc326a2b5bcb8241ba92ce233fea813be72f) |
|  | Employer agrees; $1,000 goes each way | [`a6adac97`](https://stellar.expert/explorer/testnet/tx/a6adac9706d5677365ecb9ef2aac6b893a5c1d79e2a5e167812dd7e7208d9afc) |
| **Candidate backs out after the date was moved** (real week, offer 2) | Post the offer and lock $2,000 | [`cc0c1a18`](https://stellar.expert/explorer/testnet/tx/cc0c1a18cac8ebc409921337f73403d407991ce3952a26eff1d923b507691c7b) |
|  | Candidate accepts | [`66f02dd8`](https://stellar.expert/explorer/testnet/tx/66f02dd809dbb17c8b090ce2770ae7750869b25aeb91e545eeabb2df79c3ec5c) |
|  | Employer asks to start a week later | [`ad4d38a6`](https://stellar.expert/explorer/testnet/tx/ad4d38a6c4b0f554765d7753f93458c28099ee44ce042f50ed713849129b4aa3) |
|  | Candidate agrees; the date moves | [`1ee173b6`](https://stellar.expert/explorer/testnet/tx/1ee173b68588ca779672f1aca2fdf456fbee9dc8f8bc8cc4c90771adcee94c55) |
|  | Candidate backs out; $2,000 returns to the employer | [`d71446de`](https://stellar.expert/explorer/testnet/tx/d71446de7823058529da588b4a6c46268538344d285cf95ccc47aac0aa8066ab) |
| **Never accepted: the employer cancels** (real week, offer 3) | Post the offer and lock $2,000 | [`fa9db751`](https://stellar.expert/explorer/testnet/tx/fa9db751bd2eeed326f26fbd5c0affa6a87ad3b11fb0debf06739270e8d3472f) |
|  | Employer cancels; $2,000 returns | [`01dcb759`](https://stellar.expert/explorer/testnet/tx/01dcb759bcdaeafb37ef94c8c8d12906e559bd06edbfca4d5d3b982c2f300171) |
| **Open and accepted on the real-week contract** (real week, offer 4) | Post the offer and lock $2,000 | [`376c9690`](https://stellar.expert/explorer/testnet/tx/376c96900c2d0aebd2d76bfb1d98a17fc629b4c313ba1d86f170be63dc35dc5b) |
|  | Candidate accepts | [`cbd4abaf`](https://stellar.expert/explorer/testnet/tx/cbd4abaf1538b6e2a577b6d4d37684968f95c6c344cb7e7f759f6adaeb751011) |

Recorded on 26 December 2026 by [`scripts/evidence.ts`](scripts/evidence.ts). Entries were extended to
at least 120 days from then. A testnet reset would remove them: `npm run deploy` makes a new set.

## Why would an employer lock money?

This is the weakest part of the idea, so here it is plainly. Nobody makes an employer do it, and we
have not asked any.

The case for doing it: if they keep their word the money comes back, so the price is the use of it for
a few weeks, plus the risk that their plans change. That second risk exists today. The candidate
carries all of it, and this moves a chosen, capped part of it to the employer. An employer might accept
that to win a candidate who holds another offer, or to be believed when it is small, new or hiring
from far away. Whether enough of them would is the first thing we would test.

## What it cannot do

**It cannot tell whether anyone turned up to work.** It only counts signatures and time. So:

- **An employer can keep you from the money.** After a false no-show report, or a false "they started"
  that you deny, the fee is locked until one of you gives way or you agree a split. You may get nothing.
  The employer does not get it back without you either, so what they gain is leverage, for example to
  offer half.
- **A candidate can do the same to an employer.** Someone who never shows up and will not give way can
  leave the employer's fee locked for good.
- **Silence can cost either side.** If the employer says you started and you do not deny it within two
  weeks of the start date, the fee goes back to them. If the employer says nothing at all, a candidate
  who did start could still claim; the page asks them not to, and the contract cannot stop it.
- **Nothing reminds you.** There are no notifications. You have to open the page.
- **Protection starts when you accept.** Before that the employer can cancel. Accept, check the card
  says *locked if withdrawn*, and only then resign.
- **A withdrawal is the button, not the email.** An employer who cancels by email and presses nothing
  is caught by the silence rule a week after the start date, not at once.

Other limits:

- The money here is a test dollar. A real candidate would need a Stellar account with a little XLM for
  fees, and a way to turn USDC into money they can spend.
- Amounts, dates and both addresses are public. Use a fresh address. A letter with little that is
  unique in it could be guessed from its fingerprint, so letters typed into the app get a random
  reference line. A file you upload is hashed exactly as it is.
- Tax, and how a break fee sits with employment law where you live, are not handled.
- The app is not hosted. A link to an offer page works where the app is running.
- The page's event history covers about the last week. The explorer has the rest.
- **Freighter is offered but has not been tried with the real wallet.** Test accounts are what is
  tested.
- The contract is unaudited.

## What is mocked

- The money: **TESTUSD**, a test asset made by the deploy script, with a public faucet. A real
  deployment would use USDC and have no faucet.
- The demo contract's one-minute "week".
- The sample letter, and the two accounts one person plays.

Every action in the app is a real testnet transaction. There is no server.

## Evidence

Offers do get pulled after people accept them. Both sources below are surveys run by companies that
sell to job seekers, and both rely on what people say about themselves.

- [ResumeBuilder, May 2026](https://www.resumebuilder.com/7-in-10-class-of-2026-grads-were-ghosted-after-job-interviews/):
  "34% of grads who searched say they had a job offer pulled before their start date, after they had
  already accepted it." 1,000 recent and soon-to-be US graduates, polled through Pollfish; the 34% is
  of those who were searching.
- [Huntr, Q1 2026](https://huntr.co/research/job-search-trends-q1-2026): "18% of survey respondents had
  a job offer withdrawn in Q1 2026", in a 593-respondent web survey run from 13 April to 3 May 2026.

Neither measures what people lost, or whether an employer would put money down. We have not
interviewed candidates or employers.

## Similar work

[Proof or Pay](https://jiangonemm.github.io/proof-or-pay/), also on Stellar, locks a stake behind a
promise: proof passes by default, and an objection convenes a jury. It is about personal goals, not job
offers. Offer Letter has no judge. The employer's own withdrawal is what pays, silence has a fixed
meaning, and a real disagreement is left to the two people.

On 26 December 2026 we searched the web and GitHub and found no job-offer version on any chain. This
event's list of entries is private, so we could not check it.

## How it is built

| Part | Where |
| --- | --- |
| Offer contract (Rust, soroban-sdk 30) | [`contracts/offer`](contracts/offer/src/lib.rs), explained in [docs/contract.md](docs/contract.md) |
| Test dollar faucet | [`contracts/faucet`](contracts/faucet/src/lib.rs) |
| Web app (React, TypeScript, `@stellar/stellar-sdk` 17) | [`web/src`](web/src): `model` is the rules and hashing, `chain` talks to testnet, `ui` is the pages |
| Deploy, record, verify | [`scripts`](scripts) |

A signature covers whatever the called contract does with it, so the offer page asks for one only when
the contract in its link runs the recorded code and holds the recorded token. A link to a look-alike
is flagged and can only be read.

## Tests

```bash
npm ci
npm run check          # types and formatting
npm test               # 24 tests of the rules, hashing, money, errors and sending
npm run verify         # the testnet references above
npx playwright install chromium
npm run test:browser   # 6 end-to-end tests of the real app on testnet, about 5 minutes
```

The contracts need Rust (the version in `rust-toolchain.toml`) and Stellar CLI 30:

```bash
npm run contracts:test   # builds the wasm, then 54 tests, 5 of them against the built files
```

To deploy your own copy: `npm run contracts:build`, `npm run deploy`, `npm run evidence`.

## Licence

[MIT](LICENSE)
