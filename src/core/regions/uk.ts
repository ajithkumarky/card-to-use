import type { RegionRules } from './types';

/** United Kingdom: Tesco's Clubcard bonus, UK shop and rail names in statement lines, and UK bank wording. */
export const UK_RULES: RegionRules = {
  brands: {
    tesco: { name: 'Tesco', pattern: /\btesco\b(?!\s*(bank|mobile|insurance|petrol|fuel|pfs))/, category: 'groceries' },
    virgin: { name: 'Virgin Atlantic', pattern: /virgin\s*atlantic|virginatlantic/, category: 'airfare' },
    ba: { name: 'British Airways', pattern: /british\s*airways|\bba\.com|\bba\s*(flight|holidays)/, category: 'airfare' },
    johnlewis: { name: 'John Lewis', pattern: /john\s*lewis/, category: 'other' },
    waitrose: { name: 'Waitrose', pattern: /\bwaitrose\b/, category: 'groceries' },
    mands: { name: 'Marks & Spencer', pattern: /marks\s*(&|and)?\s*spencer|\bm\s*&\s*s\b|\bm and s\b/, category: 'other' },
    sainsburys: { name: 'Sainsbury’s', pattern: /sainsbury/, category: 'groceries' },
    asda: { name: 'Asda', pattern: /\basda\b(?!\s*(money|petrol|fuel|pharmacy))/, category: 'groceries' },
  },
  accepts: {},
  merchantRules: [
    [/petrol|diesel|forecourt|service station|motorway services|ev charg/, 'gas'],
    [/pharmacy|chemist/, 'drugstore'],
    [/\bco-?op\b|londis|nisa local|premier stores|\bspar\b|costcutter|budgens|best-one|one stop|convenience|\bsupermarket/, 'groceries'],
    [/restaurant|cafe|coffee|\bpub\b|\binn\b|tavern|bistro|takeaway|kebab|fish (&|and) chips|bakery|brasserie|tandoori|curry|pizzeria|\bbar\b|\bgrill\b/, 'dining'],
    [/\btfl\b|oyster|congestion|dart charge|\bulez\b|ringgo|justpark|\bncp\b|parking|\btaxi\b|\bcabs?\b|\btoll\b/, 'transit'],
    [/trainline|national rail|\brail\b|\btrain\b|eurostar|ferries|ferry|coach/, 'travel'],
    [/council tax|water|energy|electric|broadband|mobile|tv licen[cs]e|insurance|\bgas\b/, 'utilities'],
    [/cinema|theatre|theater|ticketmaster|museum|\bnational trust\b/, 'entertainment'],
  ],
  bankRules: [
    [/fuel|petrol|diesel/, 'gas'],
    [/transport/, 'transit'],
    [/utilit|bills|telecom|phone|broadband/, 'utilities'],
    [/restaurant|eating|dining|food|bars?\b|pubs?\b/, 'dining'],
    [/grocer|supermarket/, 'groceries'],
    [/travel|airline|rail|hotel|lodging|holiday/, 'travel'],
    [/health|pharma|chemist/, 'drugstore'],
    [/entertain|cinema|leisure/, 'entertainment'],
  ],
  labels: { gas: 'Petrol and EV charging', drugstore: 'Chemists and pharmacies', wholesale: 'Cash and carry', utilities: 'Bills and utilities' },
  paymentPattern: /standing order|\bpot_|savings pot|\b(to|from) (savings|pot)\b|direct debit|\bdd payment|faster payment|\bbacs\b|bill payment|online payment|payment received|payment - thank/,
  notPurchasePattern: /\bsalary\b|\bwages\b|\bbgc\b|non[- ]sterling (transaction )?fee|foreign (usage|transaction) (fee|charge)|cash advance|late (payment )?fee|annual fee|interest (charged|charge)|\bcashback (credit|payment|received)\b|points? redemption/,
};
