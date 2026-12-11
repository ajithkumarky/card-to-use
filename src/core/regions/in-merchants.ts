import { simple, type Merchant } from '../merchant-kit';

const CASH_AND_CARRY = 'Codes as a wholesale club or cash-and-carry, so grocery and supermarket bonuses usually don’t apply.';
const WALLET = 'Loading a wallet usually earns no rewards or cashback on most Indian cards.';
const FUEL = 'Fuel usually earns no reward points, and many cards exclude it from cashback too. Most give a 1% fuel surcharge waiver on fills of ₹400 to ₹4,000, capped each month.';
const QUICK = 'Quick-commerce apps usually code as grocery stores.';
const DELIVERY = 'Food delivery apps usually code as restaurants.';

/** India merchant directory: the chains and apps people pay at, matched by name. */
export const IN_MERCHANTS: Merchant[] = [
  // Online marketplaces
  { name: 'Amazon Pay', pattern: /amazon\s*pay|amzpay/, category: 'utilities', note: 'Bills, recharges and Amazon Pay balance top-ups. The ICICI Amazon Pay card pays 2% on partner bill payments.' },
  { name: 'Amazon Fresh', pattern: /amazon\s*fresh/, category: 'groceries' },
  { name: 'Amazon', pattern: /amazon|amzn/, category: 'amazon' },
  { name: 'Flipkart', pattern: /flipkart|\bfkrt\b/, category: 'online' },
  { name: 'Myntra', pattern: /myntra/, category: 'online' },
  { name: 'Ajio', pattern: /\bajio\b/, category: 'online' },
  { name: 'Nykaa', pattern: /nykaa/, category: 'online' },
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
  { name: 'Swiggy', pattern: /swiggy/, category: 'dining', note: DELIVERY },
  { name: 'Zomato', pattern: /zomato/, category: 'dining', note: DELIVERY },
  { name: 'Blinkit', pattern: /blinkit|grofers/, category: 'groceries', note: QUICK },
  { name: 'Zepto', pattern: /\bzepto/, category: 'groceries', note: QUICK },
  { name: 'BigBasket', pattern: /big\s*basket|bigbasket/, category: 'groceries' },
  { name: 'JioMart', pattern: /jio\s*mart/, category: 'groceries' },
  { name: 'Licious', pattern: /licious/, category: 'groceries' },
  { name: 'EatSure', pattern: /eatsure|faasos|behrouz|box8/, category: 'dining', note: DELIVERY },

  // Supermarkets
  { name: 'DMart', pattern: /d[\s-]?mart|avenue supermarts/, category: 'groceries' },
  { name: 'Reliance Smart', pattern: /reliance\s*(smart|fresh|retail)/, category: 'groceries' },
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

  // Travel agencies and trains
  { name: 'IRCTC', pattern: /irctc|indian railways?\b/, category: 'travel', note: 'Train tickets code as travel. Many cards add a payment-gateway fee on IRCTC.' },
  ...simple('travel', ['MakeMyTrip', 'Goibibo', 'Cleartrip', 'EaseMyTrip', 'Yatra', 'ixigo', 'RedBus', 'AbhiBus', 'Agoda', 'Booking.com', 'Expedia', 'Thomas Cook', 'SOTC', 'Cox & Kings', 'Club Mahindra Holidays', 'Zoomcar', 'Revv', 'Savaari', 'Airbnb']),

  // Rides and transit
  ...simple('transit', ['Uber', 'Ola Cabs', 'Rapido', 'Namma Yatri', 'BluSmart', 'Meru Cabs', 'Delhi Metro', 'DMRC', 'Mumbai Metro', 'Namma Metro', 'BMRCL', 'BMTC', 'FASTag', 'NHAI', 'Yulu', 'Bounce']),

  // Streaming
  ...simple('streaming', ['Netflix', 'Hotstar', 'JioHotstar', 'JioCinema', 'Prime Video', 'SonyLIV', 'Zee5', 'Spotify', 'JioSaavn', 'Gaana', 'Apple Music', 'YouTube Premium', 'Voot', 'MX Player', 'Aha Video', 'Sun NXT', 'Hungama', 'Wynk', 'Audible', 'Lionsgate Play', 'Disney+']),

  // Entertainment
  ...simple('entertainment', ['BookMyShow', 'PVR', 'INOX', 'Cinepolis', 'Carnival Cinemas', 'Miraj Cinemas', 'Paytm Insider', 'District by Zomato', 'Wonderla', 'Imagica', 'Smaaash', 'Playo', 'Cult.fit']),

  // Pharmacy and health
  ...simple('drugstore', ['Apollo Pharmacy', 'MedPlus', 'Tata 1mg', '1mg', 'PharmEasy', 'Netmeds', 'Wellness Forever', 'Practo', 'Frank Ross', 'Noble Plus', 'Dr Morepen']),

  // Phone, internet, utilities and bills
  { name: 'Paytm Wallet', pattern: /paytm\s*(wallet|add money)|add money to wallet|wallet load|mobikwik\s*wallet|phonepe\s*wallet/, category: 'utilities', note: WALLET },
  ...simple('utilities', ['Airtel', 'Jio', 'Vodafone Idea', 'BSNL', 'MTNL', 'Tata Play', 'Dish TV', 'Sun Direct', 'ACT Fibernet', 'Hathway', 'Excitel', 'Tata Power', 'Adani Electricity', 'BESCOM', 'MSEDCL', 'BSES', 'TNEB', 'Torrent Power', 'CESC', 'Mahanagar Gas', 'Indraprastha Gas', 'Adani Gas', 'Gujarat Gas', 'BBPS', 'Bharat BillPay', 'Billdesk', 'Cred']),

  // Everything else
  ...simple('other', ['Reliance Trends', 'Westside', 'Pantaloons', 'Max Fashion', 'Shoppers Stop', 'Titan', 'Tanishq', 'Fabindia', 'IKEA', 'Decathlon', 'Hamleys', 'Bata', 'Woodland', 'Allen Solly', 'Louis Philippe', 'Van Heusen', 'Raymond', 'Zudio', 'Biba', 'W for Woman', 'H&M', 'Zara', 'Uniqlo', 'Crossword', 'Vijay Sales', 'Poorvika', 'Sangeetha Mobiles', 'Home Centre', 'Nilkamal', 'Kalyan Jewellers', 'Malabar Gold', 'Joyalukkas', 'PC Jeweller', 'CaratLane', 'Apple Store', 'Samsung Store']),
];
