# Card-payment surcharge audit (December 2026)

Scope: the ~900 businesses in `src/core/merchants.ts`. Only a business's own published page counts as a source.

## Confirmed: charges a fee for paying by card

| Business | Fee | Source |
|---|---|---|
| DTE Energy | $2.99 residential / $9.99 commercial per payment (from 2 Mar 2026; processor Paymentus) | https://www.dteenergy.com/card-fee |
| Southern California Edison | $1.65 residential / 2.15% commercial | https://www.sce.com/customer-service-center/help-center/billing-payments/paying-your-bill/card-digital-wallet-payment |
| Dominion Energy (VA page) | $1.65 residential / $14.95 non-residential for guest online/phone card payments | https://www.dominionenergy.com/virginia/paying-my-bill/pay-my-bill |
| CenturyLink / Lumen | $3.50 or $8.95 one-time self-service (page unclear which), $9.95 with an agent | https://www.centurylink.com/home/help/account/pay-bill/convenience-fee.html |
| PG&E | Reported $1.50 residential / $6.95 business (Apr 2025 news; PG&E revised again 9 Jun 2025), +1.95% on commercial cards | https://gvwire.com/2025/04/18/hey-pge-customers-get-ready-for-new-transaction-fees/ and PG&E pay page |
| National Grid (upstate NY page) | From $1.85 residential / 2.95% business via Speedpay | https://www.nationalgridus.com/Upstate-NY-Home/Billing-Payments/Ways-to-Pay |
| Xcel Energy | $1.50 residential / 2.2% non-residential per its Feb 2021 notice (may have changed) | https://www.xcelenergy.com/staticfiles/xe-responsive/Billing%20&%20Payment/Understanding%20Your%20Bill/Bill%20Inserts%20and%20Onserts/January%202021/MN_ND_SD_MI_NM_CO_All_Upcoming_Changes_to_Card_Fees_E&G.pdf |

## Not verified
Duke Energy, Georgia Power, FPL, Con Edison, Eversource, ComEd, PSE&G, Verizon, AT&T, Comcast, Spectrum, Cox, Frontier, Optimum and the rest: their pages were blocked, silent on card fees, or gave no figure. Con Edison, Frontier and Spectrum pages showed no card fee. Duke Energy historically charged one (EEI, 2022) but later moved to fee-free in SC; unconfirmed now. Retailers, restaurants, airlines and hotels in the list: no surcharge found, but many individual franchises and gas stations add cash-discount pricing, which can't be captured per brand.
