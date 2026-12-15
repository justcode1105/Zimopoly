// Game state machine. Pure: gameReducer(state, action) -> new state. No React, no Math.random.
//
// Flow: ROLL -> (BUY | AUCTION | DEBT | ACTION) -> END_TURN -> next player's ROLL
// Actions: ROLL_DICE, BUY, DECLINE_BUY, BID {amount}, PASS, BUILD {tileId}, SELL_BUILDING {tileId},
//   MORTGAGE {tileId}, UNMORTGAGE {tileId}, PAY_JAIL_FINE, USE_JAIL_CARD, PROPOSE_TRADE {trade},
//   ACCEPT_TRADE, DECLINE_TRADE, CANCEL_TRADE, PAY_DEBT, DECLARE_BANKRUPTCY, END_TURN
// Every number a house rule can change is read from state.rules (frozen when the match starts).
import { TILES, JAIL_POS, BOARD_SIZE, TOKENS, MAX_BUILDINGS, isOwnable } from './board.js';
import { rollDie, shuffle } from './rng.js';
import { LUCK, COMMUNITY } from './cards.js';
import { PHASE } from './phases.js';
import { setPlayer, addCash, setProp, logEvent, activePlayers } from './util.js';
import {
  rentFor, canBuild, canSellBuilding, canMortgage, canUnmortgage, houseCostOf,
  mortgageValue, unmortgageCost, ownedTiles, netWorth,
} from './rules.js';
import { DEFAULT_RULES, normalizeRules, rulesHash, isDefaultRules } from './houseRules.js';
import {
  normalizeTrade, validateTradeContent, validateTradeProposal, applyTrade,
} from './trade.js';

// ---------- setup ----------
export function createGame(playerConfigs, seed = Date.now() >>> 0, options = {}) {
  if (playerConfigs.length < 2 || playerConfigs.length > 6) throw new Error('A match needs 2-6 players.');

  const norm = normalizeRules(options.rules ?? {}, DEFAULT_RULES);
  if (norm.rejected.length)
    throw new Error(`Invalid house rules: ${norm.rejected.map((r) => `${r.key} ${r.reason}`).join('; ')}`);
  const rules = norm.rules;
  const hash = rulesHash(rules);
  const isDefault = isDefaultRules(rules);

  // House rules must be approved by every player (the lobby produces this approval).
  if (!isDefault && !options.devSkipApproval) {
    const a = options.approval;
    if (!a || a.hash !== hash || !playerConfigs.every((_, i) => a.approvedBy?.includes(i)))
      throw new Error('House rules must be approved by every player (use the lobby).');
  }

  const players = playerConfigs.map((p, i) => ({
    id: i, name: p.name, isBot: !!p.isBot, token: p.token ?? TOKENS[i % TOKENS.length],
    cash: rules.startingCash, position: 0, inJail: false, jailTurns: 0, getOutCards: [], bankrupt: false,
  }));
  const properties = {};
  for (const t of TILES) if (isOwnable(t)) properties[t.id] = { owner: null, houses: 0, mortgaged: false };

  let rng = seed >>> 0;
  const cardDefs = {
    luck: [...LUCK, ...rules.customCards.filter((c) => c.deck === 'luck')],
    community: [...COMMUNITY, ...rules.customCards.filter((c) => c.deck === 'community')],
  };
  const luck = shuffle(cardDefs.luck.map((_, i) => i), rng);
  const community = shuffle(cardDefs.community.map((_, i) => i), luck.seed);
  rng = community.seed;

  if (rules.dealProperties > 0) {
    const ids = TILES.filter(isOwnable).map((t) => t.id);
    const sh = shuffle(ids, rng);
    rng = sh.seed;
    const per = Math.min(rules.dealProperties, Math.floor(ids.length / players.length));
    let k = 0;
    for (let r = 0; r < per; r++) for (const p of players) properties[sh.array[k++]].owner = p.id;
  }

  return {
    phase: PHASE.ROLL, turn: 0, round: 1, currentPlayer: 0, rngSeed: rng,
    dice: [0, 0], doublesCount: 0, rollAgain: false,
    rules,
    rulesApproval: {
      hash, mode: isDefault ? 'default' : 'unanimous',
      approvedBy: options.approval?.approvedBy ?? [], source: options.approval?.source ?? (isDefault ? 'default' : 'dev'),
    },
    players, properties, cardDefs,
    bank: { houses: rules.houseSupply, hotels: rules.hotelSupply },
    pot: 0,
    decks: {
      luck: { order: luck.array, pos: 0, removed: [] },
      community: { order: community.array, pos: 0, removed: [] },
    },
    pendingTile: null, auction: null, debt: null, pendingMove: null, trade: null, tradesThisTurn: 0,
    winner: null, winReason: null, standings: null, log: [],
  };
}

// Confirms the rules in a game state are exactly the ones that were approved (detects a tampering host).
export const verifyRulesApproval = (state) => rulesHash(state.rules) === state.rulesApproval.hash;

// ---------- money & movement ----------
// Charge a player. creditorId null = the bank (or the jackpot pot when toPot and the rule is on).
function charge(state, debtorId, amount, creditorId = null, toPot = false) {
  if (amount <= 0) return state;
  const debtor = state.players[debtorId];
  if (debtor.cash >= amount) {
    let s = addCash(state, debtorId, -amount);
    if (creditorId !== null) s = addCash(s, creditorId, amount);
    else if (toPot && s.rules.freeParkingPot) s = { ...s, pot: s.pot + amount };
    return s;
  }
  return { ...state, phase: PHASE.DEBT, debt: { debtorId, amount, creditorId, toPot } };
}

function movePlayer(state, pid, steps) {
  const from = state.players[pid].position;
  const to = (((from + steps) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
  let s = setPlayer(state, pid, { position: to });
  if (steps > 0 && to < from) {
    s = addCash(s, pid, s.rules.startSalary);
    s = logEvent(s, 'passedStart', { player: pid });
  }
  if (from !== to) s = logEvent(s, 'moved', { player: pid, from, to });
  return s;
}

const moveForwardTo = (state, pid, pos) =>
  movePlayer(state, pid, (pos - state.players[pid].position + BOARD_SIZE) % BOARD_SIZE);

function sendToJail(state, pid) {
  let s = setPlayer(state, pid, { position: JAIL_POS, inJail: true, jailTurns: 0 });
  s = logEvent(s, 'wentToLockup', { player: pid });
  return { ...s, rollAgain: false, doublesCount: 0, phase: PHASE.ACTION, pendingTile: null };
}

// ---------- building supply ----------
const takeFromBank = (s, houses, hotels) =>
  s.rules.limitedBuildings ? { ...s, bank: { houses: s.bank.houses - houses, hotels: s.bank.hotels - hotels } } : s;
const returnBuildingsToBank = (s, h) => {
  if (!s.rules.limitedBuildings || h === 0) return s;
  return h === MAX_BUILDINGS
    ? { ...s, bank: { ...s.bank, hotels: s.bank.hotels + 1 } }
    : { ...s, bank: { ...s.bank, houses: s.bank.houses + h } };
};

// ---------- landing ----------
export function landOn(state) {
  const pid = state.currentPlayer;
  const tile = TILES[state.players[pid].position];
  let s = { ...state, phase: PHASE.ACTION, pendingTile: null };
  switch (tile.type) {
    case 'start':
      if (s.rules.landOnStartBonus > 0) {
        s = addCash(s, pid, s.rules.landOnStartBonus);
        s = logEvent(s, 'startBonus', { player: pid, amount: s.rules.landOnStartBonus });
      }
      return s;
    case 'property':
    case 'rank':
    case 'utility': {
      const prop = s.properties[tile.id];
      if (prop.owner === null) return { ...s, phase: PHASE.BUY, pendingTile: tile.id };
      if (prop.owner === pid || prop.mortgaged) return s;
      if (s.rules.noRentInJail && s.players[prop.owner].inJail) return logEvent(s, 'rentWaivedLockup', { player: pid, owner: prop.owner });
      const rent = rentFor(s, tile, s.dice[0] + s.dice[1]);
      s = logEvent(s, 'paidRent', { player: pid, owner: prop.owner, tile: tile.id, amount: rent });
      return charge(s, pid, rent, prop.owner);
    }
    case 'tax': {
      const amount = Math.round(tile.amount * s.rules.taxMultiplier);
      s = logEvent(s, 'paidTax', { player: pid, amount });
      return charge(s, pid, amount, null, true);
    }
    case 'luck':
    case 'community':
      return s.rules.cardsEnabled ? drawAndApply(s, tile.type) : s;
    case 'freeparking':
      if (s.rules.freeParkingPot && s.pot > 0) {
        const pot = s.pot;
        s = addCash({ ...s, pot: 0 }, pid, pot);
        s = logEvent(s, 'collectedPot', { player: pid, amount: pot });
      }
      return s;
    case 'gotolockup':
      return sendToJail(s, pid);
    default:
      return s;
  }
}

function drawAndApply(state, deckName) {
  const pid = state.currentPlayer;
  const deck = state.decks[deckName];
  const cards = state.cardDefs[deckName];
  let idx = null;
  let nextPos = deck.pos;
  for (let i = 0; i < cards.length; i++) {
    const c = deck.order[(deck.pos + i) % cards.length];
    if (!deck.removed.includes(c)) { idx = c; nextPos = (deck.pos + i + 1) % cards.length; break; }
  }
  if (idx === null) return state;
  const card = cards[idx];
  let s = { ...state, decks: { ...state.decks, [deckName]: { ...deck, pos: nextPos } } };
  s = logEvent(s, 'drewCard', { player: pid, deck: deckName, card: card.id });

  switch (card.type) {
    case 'gain': return addCash(s, pid, card.amount);
    case 'pay': return charge(s, pid, card.amount, null, true);
    case 'moveTo': return landOn(moveForwardTo(s, pid, card.pos));
    case 'moveBack': return landOn(movePlayer(s, pid, -card.steps));
    case 'goToLockup': return sendToJail(s, pid);
    case 'getOutCard': {
      s = setPlayer(s, pid, { getOutCards: [...s.players[pid].getOutCards, { deck: deckName, idx }] });
      return { ...s, decks: { ...s.decks, [deckName]: { ...s.decks[deckName], removed: [...deck.removed, idx] } } };
    }
    case 'collectFromEach': {
      for (const o of activePlayers(s)) {
        if (o.id === pid) continue;
        const pay = Math.min(s.players[o.id].cash, card.amount); // simplification: others pay what they can
        s = addCash(addCash(s, o.id, -pay), pid, pay);
      }
      return s;
    }
    case 'payEach': {
      const others = activePlayers(s).filter((o) => o.id !== pid);
      const total = card.amount * others.length;
      if (s.players[pid].cash >= total) {
        s = addCash(s, pid, -total);
        for (const o of others) s = addCash(s, o.id, card.amount);
        return s;
      }
      return charge(s, pid, total, null, true); // simplification: can't afford -> owed to the bank
    }
    case 'repairs': {
      let cost = 0;
      for (const t of ownedTiles(s, pid)) {
        const h = s.properties[t.id].houses;
        cost += h === MAX_BUILDINGS ? card.perHotel : h * card.perHouse;
      }
      return charge(s, pid, cost, null, true);
    }
    default: return s;
  }
}

// ---------- auctions ----------
function startAuction(state, tileId) {
  const order = activePlayers(state).map((p) => p.id);
  const start = order.indexOf(state.currentPlayer);
  const bidders = [...order.slice(start), ...order.slice(0, start)];
  return {
    ...state, phase: PHASE.AUCTION, pendingTile: null,
    auction: { tileId, bidders, turnIdx: 0, currentBid: 0, highBidder: null },
  };
}

function concludeAuction(state) {
  const { tileId, currentBid, highBidder } = state.auction;
  let s = { ...state, auction: null, phase: PHASE.ACTION };
  if (highBidder === null) return logEvent(s, 'auctionNoSale', { tile: tileId });
  s = addCash(s, highBidder, -currentBid);
  s = setProp(s, tileId, { owner: highBidder });
  return logEvent(s, 'auctionWon', { player: highBidder, tile: tileId, amount: currentBid });
}

function auctionBid(state, amount) {
  const a = state.auction;
  const bidder = a.bidders[a.turnIdx];
  if (!Number.isInteger(amount) || amount <= a.currentBid || amount > state.players[bidder].cash) return state;
  const next = { ...a, currentBid: amount, highBidder: bidder };
  if (a.bidders.length === 1) return concludeAuction({ ...state, auction: next });
  return { ...state, auction: { ...next, turnIdx: (a.turnIdx + 1) % a.bidders.length } };
}

function auctionPass(state) {
  const a = state.auction;
  const bidders = a.bidders.filter((_, i) => i !== a.turnIdx);
  const next = { ...a, bidders, turnIdx: bidders.length ? a.turnIdx % bidders.length : 0 };
  if (bidders.length === 0 || (bidders.length === 1 && a.highBidder !== null))
    return concludeAuction({ ...state, auction: next });
  return { ...state, auction: next };
}

// ---------- dice, jail, turns ----------
function rollDice(state) {
  if (state.phase !== PHASE.ROLL) return state;
  const pid = state.currentPlayer;
  const player = state.players[pid];
  const r1 = rollDie(state.rngSeed);
  const r2 = rollDie(r1.seed);
  const total = r1.value + r2.value;
  const isDouble = r1.value === r2.value;
  let s = { ...state, dice: [r1.value, r2.value], rngSeed: r2.seed };
  s = logEvent(s, 'rolled', { player: pid, dice: s.dice });

  if (player.inJail) {
    if (isDouble) {
      s = setPlayer(s, pid, { inJail: false, jailTurns: 0 });
      return landOn(movePlayer({ ...s, rollAgain: false }, pid, total));
    }
    const turns = player.jailTurns + 1;
    if (turns < s.rules.jailMaxTurns)
      return { ...setPlayer(s, pid, { jailTurns: turns }), phase: PHASE.ACTION, rollAgain: false };
    s = setPlayer({ ...s, rollAgain: false }, pid, { inJail: false, jailTurns: 0 });
    const paid = charge(s, pid, s.rules.jailFine, null, true);
    if (paid.phase === PHASE.DEBT) return { ...paid, pendingMove: total };
    return landOn(movePlayer(paid, pid, total));
  }

  if (isDouble) {
    const dc = state.doublesCount + 1;
    if (dc >= s.rules.maxDoubles) return sendToJail({ ...s, doublesCount: 0 }, pid);
    s = { ...s, doublesCount: dc, rollAgain: true };
  } else {
    s = { ...s, doublesCount: 0, rollAgain: false };
  }
  return landOn(movePlayer(s, pid, total));
}

// ---------- ending the game ----------
function standingsOf(s) {
  return s.players
    .map((p) => ({ id: p.id, name: p.name, bankrupt: p.bankrupt, cash: p.cash, netWorth: p.bankrupt ? 0 : netWorth(s, p.id) }))
    .sort((a, b) => b.netWorth - a.netWorth || b.cash - a.cash || a.id - b.id);
}
function finishGame(s, reason) {
  const standings = standingsOf(s);
  return { ...s, phase: PHASE.GAME_OVER, winner: standings[0].id, winReason: reason, standings };
}

function nextTurn(state) {
  const n = state.players.length;
  let next = state.currentPlayer;
  do { next = (next + 1) % n; } while (state.players[next].bankrupt);
  const wrapped = next <= state.currentPlayer;
  const s = {
    ...state, currentPlayer: next, turn: state.turn + 1, round: state.round + (wrapped ? 1 : 0),
    phase: PHASE.ROLL, doublesCount: 0, rollAgain: false, pendingTile: null, tradesThisTurn: 0,
  };
  const { winNetWorth, maxRounds } = s.rules;
  if (winNetWorth > 0 && activePlayers(s).some((p) => netWorth(s, p.id) >= winNetWorth))
    return finishGame(s, 'netWorthTarget');
  if (maxRounds > 0 && s.round > maxRounds) return finishGame(s, 'maxRounds');
  return s;
}

// ---------- debt & bankruptcy ----------
function returnJailCard(state, card) {
  const deck = state.decks[card.deck];
  return {
    ...state,
    decks: { ...state.decks, [card.deck]: { ...deck, removed: deck.removed.filter((i) => i !== card.idx) } },
  };
}

function declareBankruptcy(state) {
  const { debtorId, creditorId, toPot } = state.debt;
  const debtor = state.players[debtorId];
  let s = state;
  for (const t of ownedTiles(s, debtorId)) {
    s = returnBuildingsToBank(s, s.properties[t.id].houses);
    s = setProp(s, t.id, creditorId === null
      ? { owner: null, houses: 0, mortgaged: false }
      : { owner: creditorId, houses: 0 });
  }
  if (creditorId !== null) {
    s = addCash(s, creditorId, debtor.cash);
    s = setPlayer(s, creditorId, { getOutCards: [...s.players[creditorId].getOutCards, ...debtor.getOutCards] });
  } else {
    if (toPot && s.rules.freeParkingPot) s = { ...s, pot: s.pot + debtor.cash };
    for (const c of debtor.getOutCards) s = returnJailCard(s, c);
  }
  s = setPlayer(s, debtorId, { bankrupt: true, cash: 0, getOutCards: [] });
  s = logEvent({ ...s, debt: null, pendingMove: null, rollAgain: false, doublesCount: 0, phase: PHASE.ACTION },
    'bankrupt', { player: debtorId, creditor: creditorId });
  return activePlayers(s).length === 1 ? finishGame(s, 'lastStanding') : s;
}

function payDebt(state) {
  const { debtorId, amount, creditorId, toPot } = state.debt;
  if (state.players[debtorId].cash < amount) return state;
  let s = addCash(state, debtorId, -amount);
  if (creditorId !== null) s = addCash(s, creditorId, amount);
  else if (toPot && s.rules.freeParkingPot) s = { ...s, pot: s.pot + amount };
  const move = s.pendingMove;
  s = { ...s, debt: null, pendingMove: null, phase: PHASE.ACTION };
  return move ? landOn(movePlayer(s, debtorId, move)) : s;
}

// ---------- the reducer ----------
const MANAGE_PHASES = [PHASE.ROLL, PHASE.ACTION];

export function gameReducer(state, action) {
  if (state.phase === PHASE.GAME_OVER) return state;
  const pid = state.currentPlayer;
  const player = state.players[pid];
  const rules = state.rules;

  switch (action.type) {
    case 'ROLL_DICE':
      return rollDice(state);

    case 'BUY': {
      if (state.phase !== PHASE.BUY) return state;
      const tile = TILES[state.pendingTile];
      if (player.cash < tile.price) return state;
      let s = setProp(addCash(state, pid, -tile.price), tile.id, { owner: pid });
      s = logEvent(s, 'bought', { player: pid, tile: tile.id, amount: tile.price });
      return { ...s, phase: PHASE.ACTION, pendingTile: null };
    }
    case 'DECLINE_BUY':
      if (state.phase !== PHASE.BUY) return state;
      return rules.noAuction
        ? { ...state, phase: PHASE.ACTION, pendingTile: null }
        : startAuction(state, state.pendingTile);

    case 'BID':
      return state.phase === PHASE.AUCTION ? auctionBid(state, action.amount) : state;
    case 'PASS':
      return state.phase === PHASE.AUCTION ? auctionPass(state) : state;

    case 'BUILD': {
      if (!MANAGE_PHASES.includes(state.phase) || !canBuild(state, pid, action.tileId).ok) return state;
      const tile = TILES[action.tileId];
      const h = state.properties[tile.id].houses;
      let s = addCash(state, pid, -houseCostOf(state, tile));
      s = h === MAX_BUILDINGS - 1 ? takeFromBank(s, -(MAX_BUILDINGS - 1), 1) : takeFromBank(s, 1, 0);
      return setProp(s, tile.id, { houses: h + 1 });
    }
    case 'SELL_BUILDING': {
      if (![...MANAGE_PHASES, PHASE.DEBT].includes(state.phase) || !canSellBuilding(state, pid, action.tileId).ok)
        return state;
      const tile = TILES[action.tileId];
      const h = state.properties[tile.id].houses;
      const half = Math.floor(houseCostOf(state, tile) / 2);
      let s = state;
      let newH = h - 1;
      let refund = half;
      if (h === MAX_BUILDINGS) {
        // hotel -> 4 houses if the bank has them, otherwise the hotel is sold down completely
        if (!rules.limitedBuildings) { /* unlimited: nothing to track */ }
        else if (s.bank.houses >= MAX_BUILDINGS - 1) s = { ...s, bank: { houses: s.bank.houses - (MAX_BUILDINGS - 1), hotels: s.bank.hotels + 1 } };
        else { s = { ...s, bank: { ...s.bank, hotels: s.bank.hotels + 1 } }; newH = 0; refund = half * MAX_BUILDINGS; }
      } else s = returnBuildingsToBank(s, 1);
      s = setProp(addCash(s, pid, refund), tile.id, { houses: newH });
      return logEvent(s, 'soldBuilding', { player: pid, tile: tile.id, amount: refund });
    }
    case 'MORTGAGE': {
      if (![...MANAGE_PHASES, PHASE.DEBT].includes(state.phase) || !canMortgage(state, pid, action.tileId).ok)
        return state;
      const tile = TILES[action.tileId];
      const amount = mortgageValue(tile);
      const s = setProp(addCash(state, pid, amount), tile.id, { mortgaged: true });
      return logEvent(s, 'mortgaged', { player: pid, tile: tile.id, amount });
    }
    case 'UNMORTGAGE': {
      if (!MANAGE_PHASES.includes(state.phase) || !canUnmortgage(state, pid, action.tileId).ok) return state;
      const tile = TILES[action.tileId];
      return setProp(addCash(state, pid, -unmortgageCost(tile, rules.mortgageInterestPct)), tile.id, { mortgaged: false });
    }

    case 'PAY_JAIL_FINE': {
      if (state.phase !== PHASE.ROLL || !player.inJail || player.cash < rules.jailFine) return state;
      return setPlayer(charge(state, pid, rules.jailFine, null, true), pid, { inJail: false, jailTurns: 0 });
    }
    case 'USE_JAIL_CARD': {
      if (state.phase !== PHASE.ROLL || !player.inJail || player.getOutCards.length === 0) return state;
      const card = player.getOutCards[player.getOutCards.length - 1];
      const s = returnJailCard(state, card);
      return setPlayer(s, pid, { inJail: false, jailTurns: 0, getOutCards: player.getOutCards.slice(0, -1) });
    }

    case 'PROPOSE_TRADE': {
      if (!action.trade) return state;
      const trade = normalizeTrade(action.trade);
      if (!validateTradeProposal(state, trade).ok) return state;
      return logEvent(
        { ...state, phase: PHASE.TRADE, trade: { ...trade, returnPhase: state.phase }, tradesThisTurn: state.tradesThisTurn + 1 },
        'tradeProposed', { from: trade.from, to: trade.to });
    }
    case 'ACCEPT_TRADE': {
      if (state.phase !== PHASE.TRADE) return state;
      const t = state.trade;
      if (action.playerId !== undefined && action.playerId !== t.to) return state;
      const v = validateTradeContent(state, t);
      const back = { ...state, phase: t.returnPhase, trade: null };
      if (!v.ok) return logEvent(back, 'tradeInvalid', { from: t.from, to: t.to });
      return logEvent({ ...applyTrade(back, t, v.fees) }, 'tradeAccepted', { from: t.from, to: t.to });
    }
    case 'DECLINE_TRADE':
    case 'CANCEL_TRADE': {
      if (state.phase !== PHASE.TRADE) return state;
      const t = state.trade;
      if (action.type === 'DECLINE_TRADE' && action.playerId !== undefined && action.playerId !== t.to) return state;
      if (action.type === 'CANCEL_TRADE' && action.playerId !== undefined && action.playerId !== t.from) return state;
      return logEvent({ ...state, phase: t.returnPhase, trade: null },
        action.type === 'DECLINE_TRADE' ? 'tradeDeclined' : 'tradeCancelled', { from: t.from, to: t.to });
    }

    case 'PAY_DEBT':
      return state.phase === PHASE.DEBT ? payDebt(state) : state;
    case 'DECLARE_BANKRUPTCY':
      return state.phase === PHASE.DEBT ? declareBankruptcy(state) : state;

    case 'END_TURN': {
      if (state.phase !== PHASE.ACTION) return state;
      if (state.rollAgain && !player.bankrupt && !player.inJail) return { ...state, phase: PHASE.ROLL, rollAgain: false };
      return nextTurn(state);
    }
    default:
      return state;
  }
}
