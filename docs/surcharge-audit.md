# Card-payment surcharge audit (December 2026)

Scope: the ~900 businesses in `src/core/merchants.ts`. Only a business's own published page counts as a source.

## Confirmed: charges a fee for paying by card

| Business | Fee | Source |
|---|---|---|
| DTE Energy | $2.99 residential / $9.99 commercial per payment (from 2 Mar 2026; processor Paymentus) | https://www.dteenergy.com/card-fee |
| Southern California Edison | $1.65 residential / 2.15% commercial | https://www.sce.com/customer-service-center/help-center/billing-payments/paying-your-bill/card-digital-wallet-payment |
| Dominion Energy (VA page) | $1.65 residential / $14.95 non-residential for guest online/phone card payments | https://www.dominionenergy.com/virginia/paying-my-bill/pay-my-bill |
| CenturyLink / Lumen | $3.50 or $8.95 one-time self-service (page unclear which), $9.95 with an agent | https://www.centurylink.com/home/help/account/pay-bill/convenience-fee.html |
| PG&E | Fee exists (revised 9 Jun 2025); amount not readable in fetched text | https://pge.com/en/account/billing-and-assistance/pay-my-bill.html |
| National Grid | "Fees apply" via Western Union Speedpay; amount not shown | https://www.nationalgridus.com/Ways-to-Pay |

## Not verified
Duke Energy, Georgia Power, FPL, Xcel, Con Edison, Eversource, ComEd, PSE&G, Verizon, AT&T, Comcast, Spectrum, Cox, Frontier, Optimum and the rest: their pages were blocked, silent on card fees, or gave no figure. Con Edison, Frontier and Spectrum pages showed no card fee. Duke Energy historically charged one (EEI, 2022) but later moved to fee-free in SC; unconfirmed now. Retailers, restaurants, airlines and hotels in the list: no surcharge found, but many individual franchises and gas stations add cash-discount pricing, which can't be captured per brand.
