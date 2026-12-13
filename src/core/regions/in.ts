import type { RegionRules } from './types';

/** India: brands that have their own cards (Swiggy, Flipkart...), name rules for UPI-era statement lines, and Indian bank wording. */
export const IN_RULES: RegionRules = {
  brands: {
    flipkart: { name: 'Flipkart', pattern: /flipkart|\bfkrt\b/, category: 'online' },
    myntra: { name: 'Myntra', pattern: /myntra/, category: 'online' },
    swiggy: { name: 'Swiggy', pattern: /swiggy/, category: 'dining' },
    zomato: { name: 'Zomato', pattern: /zomato/, category: 'dining' },
    bpcl: { name: 'BPCL', pattern: /bharat\s*petroleum|\bbpcl\b|\bbpc\b/, category: 'gas' },
    hpcl: { name: 'HPCL', pattern: /hindustan\s*petroleum|\bhpcl\b|\bhp\s*pay\b/, category: 'gas' },
    irctc: { name: 'IRCTC', pattern: /irctc/, category: 'travel' },
    iocl: { name: 'IndianOil', pattern: /indian\s*oil|\biocl\b|xtrapremium|xtrareward/, category: 'gas' },
    tataneu: { name: 'Tata Neu and Tata brands', pattern: /tata\s*neu|tataneu|tata\s*cliq|croma|tata\s*play/, category: 'online' },
  },
  accepts: {},
  merchantRules: [
    [/petrol|diesel|fuel|filling station|service station|\bhp\s*pay\b|\bcng\b/, 'gas'],
    [/pharma|medical store|medicals|chemist|\bmeds\b|apollo clinic/, 'drugstore'],
    [/kirana|provision|supermarket|hypermarket|\bfresh\b|\bmart\b|bazaar|bazar/, 'groceries'],
    [/restaurant|dhaba|bhavan|bhawan|biryani|tiffin|sweets|bakery|\bcafe\b|canteen|mess\b|udupi|kitchen/, 'dining'],
    [/airtel|\bjio\b|vodafone|\bvi\b (postpaid|prepaid)|bsnl|electricity|power (ltd|corp)|bescom|broadband|\bdth\b|recharge|postpaid|piped gas|water (board|supply)|bbps/, 'utilities'],
    [/irctc|railway|redbus|abhibus|makemytrip|goibibo|cleartrip|easemytrip|\byatra\b|ixigo/, 'travel'],
    [/\bola\b|uber|rapido|metro rail|fastag|\bbmtc\b|\bbest undertaking|parking/, 'transit'],
    [/cinema|multiplex|\bpvr\b|\binox\b|bookmyshow|amusement|water park|theme park/, 'entertainment'],
  ],
  bankRules: [
    [/fuel|petrol|diesel/, 'gas'],
    [/utilit|bill pay|telecom|recharge|dth|electric/, 'utilities'],
    [/restaurant|food|dining|eating/, 'dining'],
    [/grocer|supermarket|departmental/, 'groceries'],
    [/airline|railway|travel|hotel|lodging/, 'travel'],
    [/medical|pharma|health/, 'drugstore'],
    [/entertain|movie|cinema/, 'entertainment'],
  ],
  labels: { gas: 'Fuel and EV charging', drugstore: 'Pharmacies', amazon: 'Amazon', wholesale: 'Cash and carry', utilities: 'Bills, recharges and utilities' },
  // Money moving rather than buying: card bill payments, and the taxes, fees and credits banks add as their own lines.
  paymentPattern: /cc payment|repayment|payment received|bbps\s*(payment|cr)|neft|imps|net\s*banking|autodebit|auto debit|infinity payment|bill ?desk.*card/,
  notPurchasePattern: /\b(igst|cgst|sgst|gst)\b|fuel surcharge|surcharge waiver|late (payment )?(fee|charge)|over ?limit|joining fee|annual fee|renewal fee|emi (processing|conversion)|processing fee|interest (charge|debit)|\bfinance charges?\b|\bcashback (credit|received)\b|reward points? redemption|\breversal\b|\bwaiver\b/,
};
