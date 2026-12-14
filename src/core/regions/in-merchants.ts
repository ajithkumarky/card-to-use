import { simple, type Merchant } from '../merchant-kit';

const CASH_AND_CARRY = 'Codes as a wholesale club or cash-and-carry, so grocery and supermarket bonuses usually don’t apply.';
const WALLET = 'Loading a wallet usually earns no rewards or cashback on most Indian cards.';
const FUEL = 'Fuel usually earns no reward points, and many cards exclude it from cashback too. Most give a 1% fuel surcharge waiver on fills of ₹400 to ₹4,000, capped each month.';
const QUICK = 'Quick-commerce apps usually code as grocery stores.';
const RENT = 'Rent payments through apps usually code as rent or real estate. Most cards give no rewards on them and add a fee of about 1% plus GST, so they rarely pay off.';
const INSURANCE = 'Insurance premiums often earn no or capped rewards on many cards, and some issuers exclude them. Check your card’s exclusions list.';
const GOVT = 'Government and tax payments usually earn no rewards and often carry a convenience fee of about 1% plus GST.';
const UPI = 'Only RuPay credit cards can be linked to UPI. Rewards on UPI spends depend on your issuer: some pay them only at larger merchants, and some do not pay them at all.';
const DELIVERY = 'Food delivery apps usually code as restaurants.';

/** India merchant directory: the chains and apps people pay at, matched by name. */
export const IN_MERCHANTS: Merchant[] = [
  // Online marketplaces
  { name: 'Amazon Pay', pattern: /amazon\s*pay|amzpay/, category: 'utilities', note: 'Bills, recharges and Amazon Pay balance top-ups. The ICICI Amazon Pay card pays 2% on partner bill payments.' },
  { name: 'Amazon Fresh', pattern: /amazon\s*fresh/, category: 'groceries' },
  { name: 'Amazon', pattern: /amazon|amzn/, category: 'amazon' },
  { name: 'Flipkart', pattern: /flipkart|\bfkrt\b|\bekart\b/, category: 'online' },
  { name: 'Myntra', pattern: /myntra/, category: 'online' },
  { name: 'Ajio', pattern: /\bajio\b/, category: 'online' },
  { name: 'Nykaa', pattern: /nykaa|fsn\s*e[\s-]*commerce/, category: 'online' },
  { name: 'Meesho', pattern: /meesho/, category: 'online' },
  { name: 'Tata CLiQ', pattern: /tata\s*cliq/, category: 'online' },
  { name: 'Snapdeal', pattern: /snapdeal/, category: 'online' },
  { name: 'Croma', pattern: /\bcroma\b/, category: 'online', note: 'In-store Croma purchases usually code as electronics retail, not online shopping.' },
  { name: 'Reliance Digital', pattern: /reliance\s*digital/, category: 'other' },
  { name: 'Lenskart', pattern: /lenskart/, category: 'online' },
  { name: 'FirstCry', pattern: /firstcry/, category: 'online' },
  { name: 'Pepperfry', pattern: /pepperfry/, category: 'online' },
  { name: 'Urban Company', pattern: /urban\s*company|urbanclap/, category: 'online' },
  { name: 'Purplle', pattern: /purplle/, category: 'online' },
  { name: 'boAt', pattern: /\bboat[ -]?lifestyle|\bboat\b/, category: 'online' },
  { name: 'Tata Neu', pattern: /tata\s*neu|tataneu/, category: 'online' },
  { name: 'Paytm Mall', pattern: /paytm\s*mall/, category: 'online' },

  // Food delivery and quick commerce
  { name: 'Swiggy Instamart', pattern: /instamart/, category: 'groceries', note: QUICK },
  { name: 'Swiggy', pattern: /swiggy|bundl\s*tech/, category: 'dining', note: DELIVERY },
  { name: 'Zomato', pattern: /zomato|eternal\s*(ltd|limited)/, category: 'dining', note: DELIVERY },
  { name: 'Blinkit', pattern: /blinkit|grofers|blink\s*commerce/, category: 'groceries', note: QUICK },
  { name: 'Zepto', pattern: /\bzepto|kiranakart/, category: 'groceries', note: QUICK },
  { name: 'BigBasket', pattern: /big\s*basket|bigbasket|innovative retail/, category: 'groceries' },
  { name: 'JioMart', pattern: /jio\s*mart/, category: 'groceries' },
  { name: 'Licious', pattern: /licious/, category: 'groceries' },
  { name: 'EatSure', pattern: /eatsure|faasos|behrouz|box8/, category: 'dining', note: DELIVERY },

  // Supermarkets
  { name: 'DMart', pattern: /d[\s-]?mart|avenue supermarts/, category: 'groceries' },
  { name: 'Reliance Smart', pattern: /reliance\s*(smart|fresh|retail)|\breliance\b(?!\s*(digital|petro|trends|jio))/, category: 'groceries' },
  { name: 'More Retail', pattern: /\bmore\s*(retail|supermarket|megastore)/, category: 'groceries' },
  ...simple('groceries', ["Spencer's", "Nature's Basket", 'Star Bazaar', 'Ratnadeep', 'Spar Hypermarket', 'Lulu Hypermarket', 'Heritage Fresh', 'FreshToHome', 'Country Delight', 'Milkbasket', 'Easyday', 'Vishal Mega Mart', 'Big Bazaar', 'Namdhari', "Modern Bazaar", 'Foodhall']),
  { name: 'Metro Cash & Carry', pattern: /metro cash|metro wholesale/, category: 'wholesale', note: CASH_AND_CARRY },
  { name: 'Walmart Best Price', pattern: /best price (modern )?wholesale|walmart india/, category: 'wholesale', note: CASH_AND_CARRY },

  // Restaurants and cafes
  ...simple('dining', ["McDonald's", "Domino's", 'Pizza Hut', 'KFC', 'Burger King', 'Subway', 'Starbucks', 'Chaayos', "Haldiram's", 'Barbeque Nation', 'Cafe Coffee Day', 'Third Wave Coffee', 'Blue Tokai', 'Wow Momo', 'Biryani By Kilo', 'Dunkin', 'Tim Hortons', 'Baskin Robbins', 'Theobroma', 'Mainland China', 'Taco Bell', 'Burger Singh', 'Naturals Ice Cream', 'Dineout', 'EazyDiner', 'Sagar Ratna', 'Saravana Bhavan', 'Paradise Biryani', 'Truffles', 'Cream Stone', 'Costa Coffee', 'Gong Cha', 'Wendys', 'Chai Point', 'Subko', 'Mad Over Donuts', 'Rebel Foods', 'Pind Balluchi', 'Punjab Grill']),

  // Fuel
  { name: 'Indian Oil', pattern: /indian\s*oil|\biocl\b|xtrapremium|xtrareward/, category: 'gas', note: FUEL },
  { name: 'Bharat Petroleum', pattern: /bharat\s*petroleum|\bbpcl\b|\bbpc\b|petrol pump bharat/, category: 'gas', note: FUEL },
  { name: 'Hindustan Petroleum', pattern: /hindustan\s*petroleum|\bhpcl\b|\bhp\s*petrol/, category: 'gas', note: FUEL },
  { name: 'Shell', pattern: /\bshell\b/, category: 'gas', note: FUEL },
  { name: 'Nayara Energy', pattern: /nayara|essar\s*(oil|petrol)/, category: 'gas', note: FUEL },
  { name: 'Jio-bp', pattern: /jio[\s-]*bp/, category: 'gas', note: FUEL },
  { name: 'Reliance Petrol', pattern: /reliance\s*petro/, category: 'gas', note: FUEL },

  // Flights
  ...simple('airfare', ['IndiGo', 'Air India Express', 'Air India', 'Vistara', 'SpiceJet', 'Akasa Air', 'Alliance Air', 'Star Air', 'Fly91', 'Emirates', 'Qatar Airways', 'Etihad', 'Singapore Airlines', 'Lufthansa', 'British Airways', 'Air France', 'KLM', 'Cathay Pacific', 'Thai Airways', 'Malaysia Airlines', 'Turkish Airlines', 'Virgin Atlantic', 'Air Arabia']),

  // Hotels
  ...simple('hotels', ['Taj Hotels', 'Oberoi', 'ITC Hotels', 'Lemon Tree', 'Treebo', 'FabHotels', 'OYO', 'Radisson', 'Marriott', 'Hyatt', 'Hilton', 'Ginger Hotels', 'The Leela', 'Club Mahindra', 'Sterling Holidays', 'Zostel', 'Vivanta', 'Novotel', 'Ibis', 'Holiday Inn', 'Courtyard', 'Westin', 'Sheraton', 'Four Points']),

  // Bank booking portals
  { name: 'HDFC SmartBuy', pattern: /smart\s*buy|payzapp\s*shop/, category: 'travel', note: 'HDFC’s booking portal pays accelerated reward points on flights, hotels and vouchers, up to a monthly cap. The spend shows up under the merchant (airline, hotel or Zaggle voucher), not as SmartBuy.' },
  { name: 'Axis Travel EDGE', pattern: /travel\s*edge|edge\s*rewards\s*portal|axis\s*bank\s*edge/, category: 'travel', note: 'Axis’s booking portal pays extra EDGE points or miles on flights and hotels, with a card-specific multiplier and cap.' },
  { name: 'ICICI iShop', pattern: /i[\s-]*shop|icici\s*(travel|bank\s*offers)/, category: 'online', note: 'ICICI’s shopping and travel portal pays extra reward points at partner brands, with a card-specific cap.' },

  // Travel agencies and trains
  { name: 'IRCTC', pattern: /irctc|indian railways?\b|\bcris\b/, category: 'travel', note: 'Train tickets code as travel. Many cards add a payment-gateway fee on IRCTC.' },
  ...simple('travel', ['MakeMyTrip', 'Goibibo', 'Cleartrip', 'EaseMyTrip', 'Yatra', 'ixigo', 'RedBus', 'AbhiBus', 'Agoda', 'Booking.com', 'Expedia', 'Thomas Cook', 'SOTC', 'Cox & Kings', 'Club Mahindra Holidays', 'Zoomcar', 'Revv', 'Savaari', 'Hertz', 'Avis', 'Airbnb']),

  // Rides and transit
  ...simple('transit', ['Uber', 'Ola Cabs', 'Rapido', 'Namma Yatri', 'BluSmart', 'Meru Cabs', 'Delhi Metro', 'DMRC', 'Mumbai Metro', 'Namma Metro', 'BMRCL', 'BMTC', 'FASTag', 'NHAI', 'Yulu', 'Bounce']),

  { name: 'Ola', pattern: /\bola\b|ani\s*tech/, category: 'transit' },
  { name: 'MakeMyTrip', pattern: /make\s*my\s*trip|\bmmt\b/, category: 'travel' },

  // Streaming
  ...simple('streaming', ['Netflix', 'Hotstar', 'JioHotstar', 'JioCinema', 'Prime Video', 'SonyLIV', 'Zee5', 'Spotify', 'JioSaavn', 'Gaana', 'Apple Music', 'YouTube Premium', 'Voot', 'MX Player', 'Aha Video', 'Sun NXT', 'Hungama', 'Wynk', 'Audible', 'Lionsgate Play', 'Disney+']),

  // Entertainment
  ...simple('entertainment', ['BookMyShow', 'PVR', 'INOX', 'Cinepolis', 'Carnival Cinemas', 'Miraj Cinemas', 'Paytm Insider', 'District by Zomato', 'Wonderla', 'Imagica', 'Smaaash', 'Playo', 'Cult.fit']),

  // Pharmacy and health
  ...simple('drugstore', ['Apollo Pharmacy', 'MedPlus', 'Tata 1mg', '1mg', 'PharmEasy', 'Netmeds', 'Wellness Forever', 'Practo', 'Frank Ross', 'Noble Plus', 'Dr Morepen']),

  // Phone, internet, utilities and bills
  { name: 'Paytm Wallet', pattern: /paytm\s*(wallet|add money)|add money to wallet|wallet load|mobikwik\s*wallet|phonepe\s*wallet/, category: 'utilities', note: WALLET },
  // Rent, insurance, taxes and education: usually excluded from rewards
  { name: 'CRED Rent Pay', pattern: /cred\s*(rent|pay)|cred\s*club/, category: 'other', note: RENT },
  { name: 'NoBroker', pattern: /no\s*broker|nobroker/, category: 'other', note: RENT },
  { name: 'Paytm Rent', pattern: /paytm\s*rent/, category: 'other', note: RENT },
  { name: 'MagicBricks Pay', pattern: /magic\s*bricks|housing\.com|rent\s*pay|rentenpe|rent\s*payment|house\s*rent|flat\.to|mygate|nestaway/, category: 'other', note: RENT },
  { name: 'Policybazaar', pattern: /policy\s*bazaar|policybazaar|paisabazaar|acko|digit\s*insurance|go\s*digit/, category: 'other', note: INSURANCE },
  { name: 'LIC', pattern: /\blic\b|life insurance corp|hdfc\s*life|icici\s*pru|sbi\s*life|max\s*life|star\s*health|care\s*health|bajaj\s*allianz|insurance|assurance/, category: 'other', note: INSURANCE },
  { name: 'Income Tax', pattern: /income\s*tax|\bitd\b|tin[\s-]*nsdl|gst\s*(portal|payment)|\bgstn\b|challan|municipal|property\s*tax|\bbbmp\b|\bmcgm\b|\bpassport\b|e[\s-]*challan|parivahan|\buidai\b|\bepfo\b|\bnps\b/, category: 'other', note: GOVT },
  { name: 'School and college fees', pattern: /school|college|university|tuition|\bfees?\b.*(edu|class)|byju|unacademy|vedantu|physics\s*wallah|upgrad|coursera|udemy|\bcbse\b|\bneet\b|\bjee\b/, category: 'other', note: 'Education fees usually earn no rewards, and some banks add a fee of about 1% for paying them by card.' },

  // UPI and payment apps
  { name: 'UPI payment', pattern: /\bupi\b|\bbhim\b|google\s*pay|\bgpay\b|phone\s*pe|phonepe|\bpaytm\b|\bmobikwik\b|\bfreecharge\b|razorpay|payu\b|cashfree|\bpine\s*labs\b/, category: 'other', note: UPI },

  // Utilities, bill pay and fuel
  { name: 'Electricity and water boards', pattern: /\bkseb\b|\buppcl\b|\bpspcl\b|\btpddl\b|bses\s*(rajdhani|yamuna)|\bwbsedcl\b|\bapspdcl\b|\btsspdcl\b|\bmsedcl\b|\bdhbvn\b|\buhbvn\b|delhi jal|\bbwssb\b|\bhmwssb\b|\bbescom\b|electricity|power\s*(distribution|supply)|\bdiscom\b/, category: 'utilities', note: 'Many electricity boards add a payment fee of about 1% plus GST for credit cards, and some banks exclude or cap utilities rewards.' },
  { name: 'LPG gas cylinder', pattern: /indane|bharat\s*gas|hp\s*gas|\blpg\b|gas\s*cylinder|piped\s*gas/, category: 'utilities' },
  { name: 'HP Pay', pattern: /\bhp\s*pay\b|hpcl\s*pump|hp\s*petrol/, category: 'gas', note: FUEL },
  { name: 'Petrol pump', pattern: /petrol\s*(pump|bunk)|fuel\s*(station|pump)|filling\s*station|\bioc\b|auto\s*fuel|\bcng\b|diesel/, category: 'gas', note: FUEL },
  { name: 'EV charging', pattern: /statiq|charge\s*zone|chargezone|ather\s*grid|tata\s*power\s*ez|ez\s*charge|jio[\s-]*bp\s*pulse|\bglida\b|\bevre\b/, category: 'gas', note: 'EV charging codes as fuel or utilities depending on the operator.' },

  ...simple('utilities', ['Airtel', 'Jio', 'Vodafone Idea', 'BSNL', 'MTNL', 'Tata Play', 'Dish TV', 'Sun Direct', 'ACT Fibernet', 'Hathway', 'Excitel', 'Tata Power', 'Adani Electricity', 'BESCOM', 'MSEDCL', 'BSES', 'TNEB', 'Torrent Power', 'CESC', 'Mahanagar Gas', 'Indraprastha Gas', 'Adani Gas', 'Gujarat Gas', 'BBPS', 'Bharat BillPay', 'Billdesk', 'Cred']),


  // Everything else
  { name: 'Apple Store', pattern: /\bapple(\s*store|\s*india|\.com)?\b/, category: 'other' },
  ...simple('other', ['Reliance Trends', 'Westside', 'Pantaloons', 'Max Fashion', 'Shoppers Stop', 'Titan', 'Tanishq', 'Fabindia', 'IKEA', 'Decathlon', 'Hamleys', 'Bata', 'Woodland', 'Allen Solly', 'Louis Philippe', 'Van Heusen', 'Raymond', 'Zudio', 'Biba', 'W for Woman', 'H&M', 'Zara', 'Uniqlo', 'Crossword', 'Vijay Sales', 'Poorvika', 'Sangeetha Mobiles', 'Home Centre', 'Nilkamal', 'Kalyan Jewellers', 'Malabar Gold', 'Joyalukkas', 'PC Jeweller', 'CaratLane', 'Unicorn Store', 'Imagine Store', 'Samsung Store']),
];
