// Pure rule helpers: ownership, rent, and "can I do X" checks (shared by reducer, UI and bots).
// All numbers that house rules can change are read from state.rules.
import { TILES, GROUPS, MAX_BUILDINGS, RANK_BASE_RENT, isOwnable } from './board.js';

export const groupTiles = (group) => TILES.filter((t) => t.group === group);
export const ownedTiles = (state, pid) =>
  TILES.filter((t) => isOwnable(t) && state.properties[t.id].owner === pid);
export const ownedCount = (state, pid, type) =>
  TILES.filter((t) => t.type === type && state.properties[t.id].owner === pid).length;
export const ownsFullGroup = (state, pid, group) =>
  groupTiles(group).every((t) => state.properties[t.id].owner === pid);
export const fullGroupsOwned = (state, pid) =>
  Object.keys(GROUPS).filter((g) => ownsFullGroup(state, pid, g)).length;

export const houseCostOf = (state, tile) =>
  Math.max(1, Math.round(tile.houseCost * state.rules.buildCostMultiplier));
export const mortgageValue = (tile) => Math.floor(tile.price / 2);
export const unmortgageCost = (tile, pct = 10) => Math.ceil((mortgageValue(tile) * (100 + pct)) / 100);
export const mortgageFee = (tile, pct = 10) => Math.ceil((mortgageValue(tile) * pct) / 100);

export function netWorth(state, pid) {
  let total = state.players[pid].cash;
  for (const t of ownedTiles(state, pid)) {
    const p = state.properties[t.id];
    total += p.mortgaged ? mortgageValue(t) : t.price;
    if (t.houseCost) total += p.houses * houseCostOf(state, t);
  }
  return total;
}

export function rentFor(state, tile, diceTotal) {
  const prop = state.properties[tile.id];
  if (!prop || prop.owner === null || prop.mortgaged) return 0;
  const owner = prop.owner;
  let rent;
  if (tile.type === 'rank') rent = RANK_BASE_RENT * 2 ** (ownedCount(state, owner, 'rank') - 1);
  else if (tile.type === 'utility') rent = diceTotal * (ownedCount(state, owner, 'utility') === 2 ? 10 : 4);
  else if (prop.houses > 0) rent = tile.rent[prop.houses];
  else {
    rent = tile.rent[0];
    if (state.rules.doubleRentOnSet && ownsFullGroup(state, owner, tile.group)) rent *= 2;
  }
  return Math.round(rent * state.rules.rentMultiplier);
}

const no = (reason) => ({ ok: false, reason });
const yes = { ok: true };

export function canBuild(state, pid, tileId) {
  const tile = TILES[tileId];
  const prop = state.properties[tileId];
  if (!tile || tile.type !== 'property') return no('notBuildable');
  if (prop.owner !== pid) return no('notOwner');
  if (!ownsFullGroup(state, pid, tile.group)) return no('needFullGroup');
  const group = groupTiles(tile.group);
  if (group.some((t) => state.properties[t.id].mortgaged)) return no('groupMortgaged');
  if (prop.houses >= MAX_BUILDINGS) return no('maxBuilt');
  if (state.rules.evenBuild) {
    const min = Math.min(...group.map((t) => state.properties[t.id].houses));
    if (prop.houses > min) return no('buildEvenly');
  }
  if (state.rules.limitedBuildings) {
    if (prop.houses === MAX_BUILDINGS - 1) { if (state.bank.hotels < 1) return no('noHotelsLeft'); }
    else if (state.bank.houses < 1) return no('noHousesLeft');
  }
  if (state.players[pid].cash < houseCostOf(state, tile)) return no('notEnoughCash');
  return yes;
}

export function canSellBuilding(state, pid, tileId) {
  const tile = TILES[tileId];
  const prop = state.properties[tileId];
  if (!tile || tile.type !== 'property') return no('notBuildable');
  if (prop.owner !== pid) return no('notOwner');
  if (prop.houses <= 0) return no('nothingToSell');
  if (state.rules.evenBuild) {
    const max = Math.max(...groupTiles(tile.group).map((t) => state.properties[t.id].houses));
    if (prop.houses < max) return no('sellEvenly');
  }
  return yes;
}

export function canMortgage(state, pid, tileId) {
  const tile = TILES[tileId];
  const prop = state.properties[tileId];
  if (!tile || !isOwnable(tile)) return no('notOwnable');
  if (prop.owner !== pid) return no('notOwner');
  if (prop.mortgaged) return no('alreadyMortgaged');
  if (tile.type === 'property' && groupTiles(tile.group).some((t) => state.properties[t.id].houses > 0))
    return no('sellBuildingsFirst');
  return yes;
}

export function canUnmortgage(state, pid, tileId) {
  const tile = TILES[tileId];
  const prop = state.properties[tileId];
  if (!tile || !isOwnable(tile)) return no('notOwnable');
  if (prop.owner !== pid) return no('notOwner');
  if (!prop.mortgaged) return no('notMortgaged');
  if (state.players[pid].cash < unmortgageCost(tile, state.rules.mortgageInterestPct)) return no('notEnoughCash');
  return yes;
}
