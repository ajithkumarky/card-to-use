import type { Table } from '../core/parse';
import { REGION } from '../core/region';

type SampleMerchant = [string, string, string, number, number];

/** United Kingdom: made-up sterling purchases on a few popular cards. */
const UK_MERCHANTS: SampleMerchant[] = [
  ['TESCO STORES 3141', 'Groceries', 'Tesco Clubcard', 62, 6],
  ["SAINSBURY'S S/MKTS", 'Groceries', 'Amex Gold', 48, 4],
  ['ALDI STORES', 'Groceries', 'Barclaycard Rewards', 34, 3],
  ['PRET A MANGER', 'Eating out', 'Amex Gold', 7.5, 8],
  ['GREGGS PLC', 'Eating out', 'Barclaycard Rewards', 4, 6],
  ['DELIVEROO', 'Eating out', 'Amex Gold', 28, 3],
  ['NANDOS RESTAURANT', 'Eating out', 'Amex Gold', 42, 2],
  ['TFL TRAVEL CH', 'Transport', 'Barclaycard Rewards', 6, 12],
  ['UBER *TRIP', 'Transport', 'Amex Gold', 14, 3],
  ['TRAINLINE', 'Travel', 'Virgin Reward+', 64, 1.5],
  ['BP SERVICE STATION', 'Fuel', 'Barclaycard Rewards', 58, 3],
  ['AMAZON.CO.UK*2K4L1', 'Shopping', 'Amex Cashback Everyday', 32, 6],
  ['NETFLIX.COM', 'Entertainment', 'Amex Cashback Everyday', 10.99, 1],
  ['SPOTIFY', 'Entertainment', 'Amex Cashback Everyday', 11.99, 1],
  ['ODEON CINEMAS', 'Entertainment', 'Amex Gold', 24, 1],
  ['BRITISH GAS', 'Bills', 'Amex Cashback Everyday', 96, 1],
  ['VODAFONE LTD', 'Bills', 'Amex Cashback Everyday', 28, 1],
  ['BOOTS 1234', 'Health', 'Tesco Clubcard', 14, 2],
  ['EASYJET', 'Travel', 'Virgin Reward+', 190, 0.4],
  ['PREMIER INN', 'Travel', 'Virgin Reward+', 118, 0.4],
];

/** India: made-up rupee purchases on a few popular cards. */
const IN_MERCHANTS: SampleMerchant[] = [
  ['BIGBASKET BANGALORE', 'Groceries', 'Axis ACE', 1450, 4],
  ['DMART AVENUE SUPERMARTS', 'Groceries', 'SimplySAVE', 2300, 3],
  ['BLINKIT GURGAON', 'Groceries', 'Axis ACE', 520, 5],
  ['SWIGGY BANGALORE', 'Food', 'Millennia', 420, 8],
  ['ZOMATO ORDER', 'Food', 'Millennia', 380, 5],
  ['CHAAYOS 1182', 'Food', 'SimplySAVE', 240, 4],
  ['UBER INDIA SYSTEMS', 'Travel', 'Axis ACE', 310, 6],
  ['INDIAN OIL PETROL PUMP', 'Fuel', 'Axis ACE', 2200, 3],
  ['AMAZON PAY INDIA', 'Shopping', 'Amazon Pay Credit Card', 1850, 6],
  ['FLIPKART INTERNET', 'Shopping', 'Millennia', 2400, 2],
  ['MYNTRA DESIGNS', 'Shopping', 'Millennia', 1900, 1],
  ['NETFLIX.COM', 'Entertainment', 'Axis ACE', 649, 1],
  ['BOOKMYSHOW', 'Entertainment', 'SimplySAVE', 780, 1],
  ['AIRTEL POSTPAID', 'Bills & Utilities', 'Axis ACE', 999, 1],
  ['BESCOM ELECTRICITY', 'Bills & Utilities', 'Axis ACE', 1800, 1],
  ['APOLLO PHARMACY', 'Health', 'SimplySAVE', 640, 2],
  ['INDIGO AIRLINES', 'Travel', 'Regalia Gold', 8400, 0.5],
  ['MAKEMYTRIP INDIA', 'Travel', 'Regalia Gold', 6200, 0.4],
  ['TAJ HOTELS', 'Travel', 'Regalia Gold', 14500, 0.2],
];

/** Three months of made-up purchases, with a card column, so the app opens mid-use. */
export function sampleTable(): Table {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const merchants: SampleMerchant[] = REGION.id === 'in' ? IN_MERCHANTS : REGION.id === 'uk' ? UK_MERCHANTS : [
    ['Whole Foods Market #10234', 'Groceries', 'Double Cash', 85, 5],
    ["Trader Joe's #552", 'Groceries', 'Double Cash', 62, 4],
    ['Chipotle 2291', 'Food & Drink', 'Freedom Unlimited', 16, 5],
    ['Starbucks Store 08812', 'Food & Drink', 'Freedom Unlimited', 7, 10],
    ['DoorDash*Thai Basil', 'Food & Drink', 'Double Cash', 38, 3],
    ['Uber Trip', 'Travel', 'Double Cash', 24, 4],
    ['Shell Oil 5744', 'Gas', 'Double Cash', 48, 3],
    ['Amazon.com*2K4L1', 'Shopping', 'Double Cash', 46, 6],
    ['Netflix.com', 'Entertainment', 'Amex Gold', 23, 1],
    ['Spotify USA', 'Entertainment', 'Amex Gold', 12, 1],
    ['Costco Whse #0412', 'Shopping', 'Double Cash', 190, 1],
    ['CVS/Pharmacy #2201', 'Health & Wellness', 'Double Cash', 22, 2],
    ['Comcast Xfinity', 'Bills & Utilities', 'Double Cash', 89, 1],
    ['Delta Air Lines', 'Travel', 'Sapphire Preferred', 412, 0.4],
    ['Marriott Downtown', 'Travel', 'Sapphire Preferred', 268, 0.4],
    ['AMC Theatres 112', 'Entertainment', 'Freedom Unlimited', 34, 1],
    ['Target T-1402', 'Shopping', 'Double Cash', 58, 2],
    ['The Corner Bistro', 'Food & Drink', 'Amex Gold', 74, 2],
  ];
  const out: Table = [['Transaction Date', 'Description', 'Category', 'Amount', 'Card']];
  for (let m = 0; m < 3; m++) {
    for (const [desc, cat, card, avg, perMonth] of merchants) {
      const n = Math.floor(perMonth) + (rnd() < perMonth % 1 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const day = 1 + Math.floor(rnd() * 28);
        const date = `2026-${String(9 + m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        out.push([date, desc, cat, (avg * (0.7 + rnd() * 0.6)).toFixed(2), card]);
      }
    }
  }
  out.push(REGION.id === 'in' ? ['2026-11-20', 'CC PAYMENT RECEIVED THANK YOU', 'Payment', '-25000.00', 'Axis ACE'] : REGION.id === 'uk' ? ['2026-11-20', 'DIRECT DEBIT PAYMENT - THANK YOU', 'Payment', '-400.00', 'Barclaycard Rewards'] : ['2026-11-20', 'Payment Thank You - Web', 'Payment', '-2500.00', 'Double Cash']);
  return out;
}

export const SAMPLE_HELD = REGION.id === 'in' ? ['axis-ace', 'hdfc-millennia', 'icici-amazon-pay', 'sbi-simplysave', 'hdfc-regalia-gold'] : REGION.id === 'uk' ? ['barclaycard-rewards', 'tesco-clubcard', 'amex-preferred-gold', 'amex-cashback-everyday', 'virgin-reward-plus'] : ['amex-gold', 'chase-sapphire-preferred', 'chase-freedom-unlimited', 'citi-double-cash', 'chase-freedom-flex'];
