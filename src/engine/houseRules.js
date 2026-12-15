// House rules: a catalogue of safe, validated parameters. Nothing here can change game CODE,
// only these numbers/switches, so players (or an AI assistant) can request rules without risk.
// Every ruleset has a stable hash so all players can verify they approved exactly the same thing.

export const MAX_CUSTOM_CARDS = 10;

export const CATEGORIES = {
  economy: 'Money',
  property: 'Property & building',
  jail: 'Lockup & dice',
  cards: 'Cards',
  ending: 'Match ending',
};

const int = (min, max, def, category, label, description) => ({ type: 'integer', min, max, default: def, category, label, description });
const num = (min, max, def, category, label, description) => ({ type: 'number', min, max, default: def, category, label, description });
const bool = (def, category, label, description) => ({ type: 'boolean', default: def, category, label, description });

export const RULE_DEFS = {
  startingCash: int(200, 10000, 1500, 'economy', 'Starting cash', 'Cash every player starts with.'),
  startSalary: int(0, 1000, 200, 'economy', 'Payday salary', 'Collected when passing Payday.'),
  landOnStartBonus: int(0, 1000, 0, 'economy', 'Landing-on-Payday bonus', 'Extra cash for landing exactly on Payday.'),
  taxMultiplier: num(0, 3, 1, 'economy', 'Tax multiplier', 'Scales Income Tax and Luxury Tax (0 = no tax).'),
  rentMultiplier: num(0.25, 4, 1, 'economy', 'Rent multiplier', 'Scales all rent.'),
  mortgageInterestPct: int(0, 50, 10, 'economy', 'Mortgage interest %', 'Extra % paid when lifting a mortgage or receiving a mortgaged property in a trade.'),
  freeParkingPot: bool(false, 'economy', 'Braai Break jackpot', 'Taxes, fines and bank payments go to a pot collected by whoever lands on Braai Break.'),

  noAuction: bool(false, 'property', 'No auctions', 'If a player declines to buy, the property stays with the bank.'),
  auctionStep: int(1, 100, 10, 'property', 'Auction bid step', 'Minimum raise in auctions.'),
  doubleRentOnSet: bool(true, 'property', 'Double rent on full sets', 'Unimproved properties in a complete colour set charge double rent.'),
  evenBuild: bool(true, 'property', 'Build evenly', 'Houses must be added and sold evenly across a colour set.'),
  limitedBuildings: bool(true, 'property', 'Limited houses and hotels', 'The bank has a fixed supply of buildings.'),
  houseSupply: int(8, 64, 32, 'property', 'House supply', 'Houses in the bank (when limited).'),
  hotelSupply: int(2, 24, 12, 'property', 'Hotel supply', 'Hotels in the bank (when limited).'),
  buildCostMultiplier: num(0.25, 4, 1, 'property', 'Building cost multiplier', 'Scales the price of houses and hotels.'),
  dealProperties: int(0, 5, 0, 'property', 'Deal random properties', 'Each player starts with this many random properties.'),
  tradesEnabled: bool(true, 'property', 'Trading allowed', 'Players may trade properties, cash and Lockup cards.'),

  jailFine: int(0, 500, 50, 'jail', 'Lockup fine', 'Cost to leave the Lockup early (0 = free).'),
  jailMaxTurns: int(1, 5, 3, 'jail', 'Lockup turns', 'Failed escape rolls before the fine is forced.'),
  maxDoubles: int(2, 5, 3, 'jail', 'Doubles before Lockup', 'Rolling this many doubles in a row sends you to the Lockup.'),
  noRentInJail: bool(false, 'jail', 'No rent while owner is locked up', 'Owners in the Lockup collect no rent.'),

  cardsEnabled: bool(true, 'cards', 'Luck & Community cards', 'Turn all card tiles on or off.'),

  maxRounds: int(0, 200, 0, 'ending', 'Round limit', 'Game ends after this many rounds; richest player wins (0 = no limit).'),
  winNetWorth: int(0, 50000, 0, 'ending', 'Net-worth target', 'First player to reach this net worth wins (0 = off).'),
};

export const DEFAULT_RULES = Object.freeze({
  ...Object.fromEntries(Object.entries(RULE_DEFS).map(([k, d]) => [k, d.default])),
  customCards: [],
});

// ---------- custom cards ----------
const CARD_PARAMS = {
  gain: { amount: [1, 500] },
  pay: { amount: [1, 500] },
  payEach: { amount: [1, 200] },
  collectFromEach: { amount: [1, 200] },
  moveTo: { pos: [0, 39] },
  moveBack: { steps: [1, 6] },
  goToLockup: {},
  getOutCard: {},
  repairs: { perHouse: [1, 100], perHotel: [1, 300] },
};
export const CARD_TYPES = Object.keys(CARD_PARAMS);

const sanitizeText = (t) =>
  typeof t === 'string' ? t.replace(/[^\p{L}\p{N} .,!?'’:;()\-+%$]/gu, '').trim().slice(0, 90) : '';

const defaultCardText = (c) => {
  switch (c.type) {
    case 'gain': return `House rule: collect ${c.amount}.`;
    case 'pay': return `House rule: pay ${c.amount}.`;
    case 'payEach': return `House rule: pay ${c.amount} to each player.`;
    case 'collectFromEach': return `House rule: collect ${c.amount} from each player.`;
    case 'moveTo': return 'House rule: advance to a new space.';
    case 'moveBack': return `House rule: go back ${c.steps} spaces.`;
    case 'goToLockup': return 'House rule: go to the Lockup.';
    case 'getOutCard': return 'House rule: get out of Lockup free.';
    case 'repairs': return `House rule: pay ${c.perHouse} per house and ${c.perHotel} per hotel.`;
    default: return 'House rule card.';
  }
};

export function validateCards(list) {
  const rejected = [];
  const cards = [];
  if (!Array.isArray(list)) return { cards: null, rejected: [{ key: 'customCards', reason: 'must be a list' }] };
  list.forEach((c, i) => {
    const key = `customCards[${i}]`;
    const fail = (reason) => rejected.push({ key, reason });
    if (cards.length >= MAX_CUSTOM_CARDS) return fail(`at most ${MAX_CUSTOM_CARDS} custom cards`);
    if (!c || typeof c !== 'object') return fail('not a card');
    if (c.deck !== 'luck' && c.deck !== 'community') return fail('deck must be luck or community');
    const spec = CARD_PARAMS[c.type];
    if (!spec) return fail(`unknown card type "${String(c.type).slice(0, 20)}"`);
    const card = { deck: c.deck, type: c.type };
    for (const [param, [lo, hi]] of Object.entries(spec)) {
      const v = c[param];
      if (!Number.isInteger(v) || v < lo || v > hi) return fail(`${param} must be a whole number ${lo}-${hi}`);
      card[param] = v;
    }
    if (c.type === 'getOutCard' && cards.filter((x) => x.type === 'getOutCard').length >= 2)
      return fail('at most 2 custom Lockup-escape cards');
    card.text = sanitizeText(c.text) || defaultCardText(card);
    cards.push({ ...card, id: `custom_${cards.length + 1}` });
  });
  return { cards, rejected };
}

// ---------- validation ----------
function checkValue(def, v) {
  if (def.type === 'boolean') return typeof v === 'boolean' ? null : 'must be true or false';
  if (def.type === 'integer') {
    if (!Number.isInteger(v)) return 'must be a whole number';
  } else if (typeof v !== 'number' || !Number.isFinite(v)) return 'must be a number';
  if (v < def.min || v > def.max) return `must be between ${def.min} and ${def.max}`;
  return null;
}

// Merge `patch` onto `base`. Unknown keys and bad values are REJECTED (never guessed or clamped).
export function normalizeRules(patch = {}, base = DEFAULT_RULES) {
  const rules = { ...base, customCards: [...(base.customCards ?? [])] };
  const rejected = [];
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch))
    return { rules, applied: [], rejected: [{ key: '*', reason: 'rules must be an object' }] };

  for (const [key, value] of Object.entries(patch)) {
    if (key === 'customCards') {
      const r = validateCards(value);
      rejected.push(...r.rejected);
      if (r.cards) rules.customCards = r.cards;
      continue;
    }
    const def = Object.prototype.hasOwnProperty.call(RULE_DEFS, key) ? RULE_DEFS[key] : null;
    if (!def) { rejected.push({ key: String(key).slice(0, 40), reason: 'unknown rule' }); continue; }
    const err = checkValue(def, value);
    if (err) { rejected.push({ key, reason: err }); continue; }
    rules[key] = def.type === 'number' ? Math.round(value * 100) / 100 : value;
  }

  if (rules.winNetWorth > 0 && rules.winNetWorth <= rules.startingCash) {
    const culprit = Object.prototype.hasOwnProperty.call(patch, 'winNetWorth') ? 'winNetWorth' : 'startingCash';
    rejected.push({ key: culprit, reason: 'net-worth target must be higher than starting cash' });
    rules[culprit] = base[culprit];
  }
  return { rules, applied: diffRules(base, rules), rejected };
}

// ---------- hashing, comparing, describing ----------
function stableStringify(v) {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
export const rulesHash = (rules) => cyrb53(stableStringify(rules)).toString(16).padStart(14, '0');
export const isDefaultRules = (rules) => rulesHash(rules) === rulesHash(DEFAULT_RULES);

export function formatRuleValue(key, v) {
  if (key === 'customCards') return `${v.length} custom card${v.length === 1 ? '' : 's'}`;
  const def = RULE_DEFS[key];
  if (def.type === 'boolean') return v ? 'On' : 'Off';
  if ((key === 'maxRounds' || key === 'winNetWorth') && v === 0) return 'Off';
  if (key.endsWith('Multiplier')) return `${v}×`;
  if (key === 'mortgageInterestPct') return `${v}%`;
  return String(v);
}

export function diffRules(a, b) {
  const out = [];
  for (const [key, def] of Object.entries(RULE_DEFS)) {
    if (a[key] !== b[key])
      out.push({ key, label: def.label, category: def.category, from: a[key], to: b[key],
        fromText: formatRuleValue(key, a[key]), toText: formatRuleValue(key, b[key]) });
  }
  if (stableStringify(a.customCards ?? []) !== stableStringify(b.customCards ?? [])) {
    out.push({ key: 'customCards', label: 'Custom cards', category: 'cards',
      from: a.customCards ?? [], to: b.customCards ?? [],
      fromText: formatRuleValue('customCards', a.customCards ?? []),
      toText: formatRuleValue('customCards', b.customCards ?? []),
      cards: (b.customCards ?? []).map((c) => `${c.deck}: ${c.text}`) });
  }
  return out;
}

// Catalogue grouped for a settings screen.
export function ruleCatalogue() {
  const groups = {};
  for (const [key, def] of Object.entries(RULE_DEFS)) {
    (groups[def.category] ??= { title: CATEGORIES[def.category], rules: [] }).rules.push({ key, ...def });
  }
  return groups;
}

// ---------- presets (each is a full replacement of the defaults) ----------
export const PRESETS = {
  classic:  { label: 'Classic', description: 'Standard rules.', rules: {} },
  quick:    { label: 'Quick game', description: 'Less cash, 2 free properties each, 20 rounds.',
              rules: { startingCash: 1000, dealProperties: 2, maxRounds: 20, jailMaxTurns: 2 } },
  party:    { label: 'Party', description: 'Braai Break jackpot, bigger Payday, bonus for landing on it.',
              rules: { freeParkingPot: true, startSalary: 300, landOnStartBonus: 200 } },
  hardcore: { label: 'Hardcore', description: 'Tight money, high rent and tax, costly mortgages.',
              rules: { startingCash: 1000, rentMultiplier: 1.5, taxMultiplier: 1.5, mortgageInterestPct: 25 } },
  friendly: { label: 'Friendly', description: 'More cash, gentler rent, free Lockup exit.',
              rules: { startingCash: 2500, rentMultiplier: 0.75, jailFine: 0, startSalary: 300 } },
  builder:  { label: 'Builder', description: 'Unlimited, cheaper houses.',
              rules: { limitedBuildings: false, buildCostMultiplier: 0.75 } },
};
