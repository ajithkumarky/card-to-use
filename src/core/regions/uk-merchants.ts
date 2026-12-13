import { simple, type Merchant } from '../merchant-kit';

const SUPERSTORE = 'Supermarkets code as grocery stores; some also sell fuel and general goods, which can code differently.';
const DELIVERY = 'Food delivery apps usually code as restaurants.';
const CASH_AND_CARRY = 'Codes as a wholesale club or cash-and-carry, so grocery bonuses usually don’t apply.';

/** United Kingdom merchant directory: the chains people pay at, matched by name. */
export const UK_MERCHANTS: Merchant[] = [
  // Amazon and online
  { name: 'Amazon', pattern: /amazon|amzn/, category: 'amazon' },
  { name: 'Tesco Bank', pattern: /tesco\s*(bank|mobile)/, category: 'utilities' },
  { name: 'Tesco Petrol', pattern: /tesco\s*(petrol|fuel|pfs)|tesco\s*extra\s*petrol/, category: 'gas' },
  { name: 'Tesco', pattern: /\btesco\b/, category: 'groceries', note: SUPERSTORE },
  { name: "Sainsbury's Petrol", pattern: /sainsbury'?s\s*(petrol|fuel|pfs)/, category: 'gas' },
  ...simple('groceries', ["Sainsbury's", 'Asda', 'Morrisons', 'Aldi', 'Lidl', 'Waitrose', 'M&S Food', 'Iceland', 'Ocado', 'Booths', 'Farmfoods', 'Spar', 'Londis', 'Nisa', 'Costcutter', 'Budgens', 'Whole Foods', 'Planet Organic', 'Abel & Cole', 'Riverford', 'Gousto', 'HelloFresh', 'Tesco Express', 'Mpb Groceries', 'Gorillas', 'Getir', 'Zapp']),
  { name: 'Costco UK', pattern: /costco/, category: 'wholesale', note: CASH_AND_CARRY },
  { name: 'Makro', pattern: /\bmakro\b/, category: 'wholesale', note: CASH_AND_CARRY },
  { name: 'Booker', pattern: /\bbooker\b/, category: 'wholesale', note: CASH_AND_CARRY },
  ...simple('online', ['eBay', 'Etsy', 'ASOS', 'Boohoo', 'Zalando', 'Argos', 'Currys', 'AO.com', 'John Lewis', 'Wayfair', 'Temu', 'Shein', 'Vinted', 'Not On The High Street', 'Notonthehighstreet', 'Ocado Retail', 'Selfridges', 'Fortnum & Mason', 'Moonpig', 'Interflora', 'Gym Shark', 'Gymshark', 'MyProtein', 'Lego', 'Apple.com', 'Google Play', 'Steam', 'PlayStation', 'Xbox', 'Nintendo']),

  { name: 'Co-op Food', pattern: /\bco[\s-]*op(erative)?\b(?!\s*(bank|insurance|legal|funeral|energy))/, category: 'groceries', note: 'Co-op shops code as grocery stores. Co-op Bank, Insurance and Funeralcare code separately.' },

  // Food delivery
  { name: 'Deliveroo', pattern: /deliveroo/, category: 'dining', note: DELIVERY },
  { name: 'Just Eat', pattern: /just\s*eat|\bjet\.com/, category: 'dining', note: DELIVERY },
  { name: 'Uber Eats', pattern: /uber\s*\*?\s*eats/, category: 'dining', note: DELIVERY },
  // Restaurants and cafes
  ...simple('dining', ['Greggs', "Nando's", 'Wagamama', 'Pizza Express', 'Zizzi', 'Prezzo', 'Bella Italia', 'Leon', 'Itsu', 'Wasabi', "McDonald's", 'KFC', 'Burger King', 'Subway', "Domino's", 'Pizza Hut', 'Starbucks', 'Caffe Nero', 'Five Guys', "Gail's", 'Wahaca', 'Franco Manca', 'Dishoom', 'Honest Burgers', 'Harvester', 'Toby Carvery', 'Beefeater', 'Brewdog', 'Pizza Pilgrims', 'Tortilla', 'Barburrito', 'Yo Sushi', 'Giraffe', 'Cote Brasserie', 'Carluccios', 'Ask Italian', 'Hotel Chocolat Cafe', 'Joe & The Juice', 'Black Sheep Coffee', 'Gregg', 'Krispy Kreme', 'Dunkin', 'Taco Bell', "Papa John's", 'Chiquito', 'TGI Fridays', "Frankie & Benny's", 'Hungry Horse', 'Brewers Fayre', 'Mitchells & Butlers', 'Greene King', 'Fuller']),

  // Coffee and quick bites people type short
  { name: 'Pret A Manger', pattern: /\bpret(\s*a\s*manger)?(?![a-z0-9])/, category: 'dining' },
  { name: 'Costa Coffee', pattern: /\bcosta(?!\s*(cruise|del|rica|blanca|brava))(\s*coffee)?(?![a-z0-9])/, category: 'dining' },
  { name: 'Wetherspoon', pattern: /wetherspoons?|\bj\s*d\s*wetherspoon|\bspoons\b/, category: 'dining', note: 'Pubs code as bars and restaurants. Wetherspoon’s own app takes orders and payment, and still codes the same way.' },

  // Fuel
  ...simple('gas', ['BP', 'Shell', 'Esso', 'Texaco', 'Jet', 'Gulf', 'Murco', 'Applegreen', 'Moto', 'Welcome Break', 'Roadchef', 'Pod Point', 'Instavolt', 'Ionity', 'Osprey', 'Gridserve', 'Ecotricity', 'Shell Recharge', 'BP Pulse', 'Asda Petrol', 'Morrisons Petrol']),

  // Flights
  ...simple('airfare', ['British Airways', 'easyJet', 'Ryanair', 'Jet2', 'Virgin Atlantic', 'TUI Airways', 'Wizz Air', 'Loganair', 'Emirates', 'Aer Lingus', 'KLM', 'Lufthansa', 'Air France', 'Norwegian', 'Qatar Airways', 'Etihad', 'Turkish Airlines', 'Singapore Airlines', 'Iberia', 'Vueling', 'Flybe']),

  // Hotels
  ...simple('hotels', ['Premier Inn', 'Travelodge', 'Hilton', 'Marriott', 'IHG', 'Holiday Inn', 'Ibis', 'Novotel', 'Hyatt', 'Radisson', 'Hotel du Vin', 'Malmaison', 'Jurys Inn', 'Britannia Hotels', 'Airbnb', 'Sykes Cottages', 'Hoseasons', 'Center Parcs', 'Haven Holidays', 'Butlins', 'Park Dean']),

  // Travel and rail
  ...simple('travel', ['Trainline', 'National Rail', 'LNER', 'Avanti', 'GWR', 'CrossCountry', 'Northern Rail', 'ScotRail', 'TransPennine', 'Southeastern', 'Southern Rail', 'Thameslink', 'Eurostar', 'Booking.com', 'Expedia', 'TUI', 'Jet2holidays', 'On the Beach', 'Lastminute.com', 'Skyscanner', 'Hertz', 'Avis', 'Enterprise Rent', 'Sixt', 'National Express', 'Megabus', 'P&O Ferries', 'Brittany Ferries', 'DFDS', 'Stena Line', 'Hotels.com', 'Opodo', 'eDreams', 'Kiwi.com']),

  // Local transport
  ...simple('transit', ['TfL', 'Transport for London', 'Uber', 'Bolt', 'FreeNow', 'Lime', 'Santander Cycles', 'Addison Lee', 'Oyster', 'Citymapper', 'RingGo', 'JustPark', 'NCP', 'Dott', 'Zipcar', 'Citymapper Pass', 'Stagecoach', 'First Bus', 'Arriva', 'Go-Ahead', 'Lothian Buses', 'Tyne and Wear Metro', 'M-Ticketing', 'ParkMobile', 'Q-Park']),

  // Streaming
  ...simple('streaming', ['Netflix', 'Disney+', 'Prime Video', 'NOW TV', 'Spotify', 'Apple Music', 'YouTube Premium', 'Audible', 'BritBox', 'Paramount+', 'Discovery+', 'DAZN', 'TNT Sports', 'Deezer', 'Tidal', 'Crunchyroll', 'Apple TV+']),
  { name: 'Sky', pattern: /\bsky\b/, category: 'utilities', note: 'Sky TV, broadband and mobile bills code as telecoms. Sky Cinema and Sports passes can code as streaming.' },

  // Entertainment
  ...simple('entertainment', ['Odeon', 'Vue Cinema', 'Cineworld', 'Showcase Cinema', 'Everyman Cinema', 'Picturehouse', 'Curzon', 'Ticketmaster', 'See Tickets', 'Alton Towers', 'Legoland', 'Thorpe Park', 'Chessington', 'Madame Tussauds', 'London Eye', 'Merlin Entertainments', 'Bowlplex', 'Hollywood Bowl', 'Puttshack', 'Escape Hunt', 'AXS', 'Gigs and Tours', 'Viagogo', 'StubHub', 'SeatGeek', 'Live Nation']),

  // Pharmacy and health
  ...simple('drugstore', ['Boots', 'Superdrug', 'Lloyds Pharmacy', 'Well Pharmacy', 'Day Lewis', 'Holland & Barrett', 'Pharmacy2U', 'Chemist Direct', 'Simply Meds', 'Asda Pharmacy', 'Rowlands Pharmacy']),

  // Bills and telecoms
  ...simple('utilities', ['British Gas', 'EDF Energy', 'E.ON', 'Octopus Energy', 'Scottish Power', 'SSE', 'Bulb', 'Ovo Energy', 'Thames Water', 'Severn Trent', 'United Utilities', 'Anglian Water', 'Yorkshire Water', 'Southern Water', 'Welsh Water', 'Virgin Media', 'BT', 'TalkTalk', 'Vodafone', 'EE', 'O2', 'Giffgaff', 'Plusnet', 'Hyperoptic', 'TV Licensing', 'Utility Warehouse', 'Shell Energy', 'Lebara', 'Lyca Mobile', 'Smarty', 'iD Mobile', 'Tesco Mobile', 'Voxi', 'HMRC', 'DVLA', 'Gov.uk', ]),

  { name: 'Council Tax', pattern: /council\s*tax|\bcouncil\b/, category: 'utilities', note: 'Many councils don’t take credit cards, and those that do may not take American Express. A 2016 Choose survey found most councils declined Amex, so check how yours takes payment before relying on card rewards.' },

  { name: 'Marks & Spencer', pattern: /marks\s*(&|and)?\s*spencer|\bm\s*&\s*s\b|\bm and s\b/, category: 'other', note: 'M&S clothing and home code as a department store. M&S Food shops can code as groceries.' },

  // Everything else
  ...simple('other', ['Primark', 'H&M', 'Zara', 'TK Maxx', 'B&Q', 'Wickes', 'Screwfix', 'Homebase', 'Dunelm', 'IKEA', 'Sports Direct', 'JD Sports', 'Halfords', 'Waterstones', 'WHSmith', 'The Entertainer', 'Smyths Toys', 'Card Factory', 'Poundland', 'B&M', 'Home Bargains', 'Wilko', 'Pets at Home', 'Specsavers', 'Timpson', 'Superdry', 'Uniqlo', 'River Island', 'New Look', 'Matalan', 'Debenhams', 'Harvey Nichols', 'Harrods', 'Selfridges Store', 'Ann Summers', 'Clintons', 'The Works', 'Oliver Bonas', 'Paperchase', 'Ryman', 'Currys Store', 'Argos Store', 'Mountain Warehouse', 'Decathlon', 'Go Outdoors', 'Blacks', 'Millets', 'Evans Cycles', 'Halfords Autocentre', 'Kwik Fit', 'Costa Store']),
];
