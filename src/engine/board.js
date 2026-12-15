// Original 40-tile Zimbabwe board. Names, prices and rents are our own; tune them after bot playtests.

export const BOARD_SIZE = 40;
export const START_SALARY = 200;
export const STARTING_CASH = 1500;
export const JAIL_POS = 10;
export const JAIL_FINE = 50;
export const MAX_BUILDINGS = 5; // 5 = hotel
export const RANK_BASE_RENT = 25;
export const TOKENS = ['kombi', 'scotch-cart', 'sadza-pot', 'orange', 'drum', 'hoe'];

export const GROUPS = {
  brown:  { color: '#8b5a2b', houseCost: 50 },
  sky:    { color: '#7ec8e3', houseCost: 50 },
  pink:   { color: '#e879a8', houseCost: 100 },
  orange: { color: '#f08a24', houseCost: 100 },
  red:    { color: '#d62839', houseCost: 150 },
  yellow: { color: '#f2c94c', houseCost: 150 },
  green:  { color: '#2e8b57', houseCost: 200 },
  blue:   { color: '#2f5fb3', houseCost: 200 },
};

// rent = [base, 1 house, 2, 3, 4, hotel]
const rentTable = (price) => {
  const b = Math.max(2, Math.round(price / 25));
  return [b, b * 5, b * 15, b * 40, b * 60, b * 85];
};

const prop = (id, name, group, price) => ({
  id, type: 'property', name, group, price,
  houseCost: GROUPS[group].houseCost,
  rent: rentTable(price),
});
const rank = (id, name) => ({ id, type: 'rank', name, group: 'rank', price: 200 });
const utility = (id, name) => ({ id, type: 'utility', name, group: 'utility', price: 150 });

export const TILES = [
  { id: 0, type: 'start', name: 'Payday' },
  prop(1, 'Mbare', 'brown', 60),
  { id: 2, type: 'community', name: 'Community' },
  prop(3, 'Highfield', 'brown', 60),
  { id: 4, type: 'tax', name: 'Income Tax', amount: 200 },
  rank(5, 'Mbare Musika Rank'),
  prop(6, 'Glen View', 'sky', 100),
  { id: 7, type: 'luck', name: 'Luck' },
  prop(8, 'Budiriro', 'sky', 100),
  prop(9, 'Kuwadzana', 'sky', 120),
  { id: 10, type: 'jail', name: 'ZRP' },
  prop(11, 'Warren Park', 'pink', 140),
  utility(12, 'ZESA'),
  prop(13, 'Mufakose', 'pink', 140),
  prop(14, 'Mabvuku', 'pink', 160),
  rank(15, 'Renkini Rank'),
  prop(16, 'Waterfalls', 'orange', 180),
  { id: 17, type: 'community', name: 'Community' },
  prop(18, 'Dzivarasekwa', 'orange', 180),
  prop(19, 'Msasa', 'orange', 200),
  { id: 20, type: 'freeparking', name: 'Braai Break' },
  prop(21, 'Hillside', 'red', 220),
  { id: 22, type: 'luck', name: 'Luck' },
  prop(23, 'Famona', 'red', 220),
  prop(24, 'Burnside', 'red', 240),
  rank(25, 'Egodini Rank'),
  prop(26, 'Avondale', 'yellow', 260),
  prop(27, 'Mount Pleasant', 'yellow', 260),
  utility(28, 'ZINWA'),
  prop(29, 'Borrowdale', 'yellow', 280),
  { id: 30, type: 'gotolockup', name: 'Go To ZRP' },
  prop(31, 'Greendale', 'green', 300),
  prop(32, 'Newlands', 'green', 300),
  { id: 33, type: 'community', name: 'Community' },
  prop(34, 'Highlands', 'green', 320),
  rank(35, 'Mucheke Rank'),
  { id: 36, type: 'luck', name: 'Luck' },
  prop(37, 'Borrowdale Brooke', 'blue', 350),
  { id: 38, type: 'tax', name: 'Luxury Tax', amount: 100 },
  prop(39, 'Umwinsidale', 'blue', 400),
];

export const isOwnable = (tile) => tile.type === 'property' || tile.type === 'rank' || tile.type === 'utility';
export const TILE_BY_ID = Object.fromEntries(TILES.map((tile) => [tile.id, tile]));
