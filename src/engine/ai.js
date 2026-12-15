// Rule-based bot. chooseAction(state, level) -> one legal action. Levels: 'easy' | 'normal' | 'hard'.
// Also exports tradeScore(), handy for a "fair / unfair" hint in the trade screen.
import { TILES, GROUPS } from './board.js';
import { PHASE } from './phases.js';
import { getLegalActions, actingPlayerId } from './actions.js';
import { groupTiles, mortgageValue, fullGroupsOwned, houseCostOf, ownedTiles } from './rules.js';
import { validateTradeProposal, applyTrade, validateTradeContent } from './trade.js';

const BUFFER = { easy: 60, normal: 200, hard: 300 };
const AGGRESSION = { easy: 0.8, normal: 1.0, hard: 1.2 };
const SET_BONUS = 300;                                  // value of completing a colour set
const SET_PENALTY = { easy: 100, normal: 250, hard: 400 }; // cost of letting an opponent complete one
const TRADE_MARGIN = { easy: -60, normal: 0, hard: 60 };

const completesSet = (state, pid, tile) =>
  tile.type === 'property' &&
  groupTiles(tile.group).every((t) => t.id === tile.id || state.properties[t.id].owner === pid);

const assetValue = (state, pid) => {
  let v = state.players[pid].cash + 50 * state.players[pid].getOutCards.length;
  for (const t of ownedTiles(state, pid)) v += state.properties[t.id].mortgaged ? mortgageValue(t) : t.price;
  return v;
};

// How good is this trade for `pid`? > 0 is good. Counts asset value change plus colour-set swings.
export function tradeScore(state, pid, trade, level = 'normal') {
  const opp = pid === trade.from ? trade.to : trade.from;
  const after = applyTrade(state, trade, validateTradeContent(state, trade).fees ?? {});
  return (
    assetValue(after, pid) - assetValue(state, pid)
    + SET_BONUS * (fullGroupsOwned(after, pid) - fullGroupsOwned(state, pid))
    - SET_PENALTY[level] * (fullGroupsOwned(after, opp) - fullGroupsOwned(state, opp))
  );
}

function findTradeIdea(state, pid, level, buffer) {
  const cash = state.players[pid].cash;
  for (const g of Object.keys(GROUPS)) {
    const tiles = groupTiles(g);
    const mine = tiles.filter((t) => state.properties[t.id].owner === pid);
    if (mine.length === 0 || mine.length !== tiles.length - 1) continue;
    const target = tiles.find((t) => state.properties[t.id].owner !== pid);
    const prop = state.properties[target.id];
    if (prop.owner === null || state.players[prop.owner].bankrupt || prop.mortgaged || prop.houses > 0) continue;
    const offerCash = Math.ceil((target.price + SET_PENALTY.normal + 10) / 10) * 10;
    if (cash - offerCash < buffer) continue;
    const trade = {
      from: pid, to: prop.owner,
      offer: { cash: offerCash, tiles: [], jailCards: 0 },
      request: { cash: 0, tiles: [target.id], jailCards: 0 },
    };
    if (validateTradeProposal(state, trade).ok && tradeScore(state, pid, trade, level) >= 0) return trade;
  }
  return null;
}

export function chooseAction(state, level = 'normal') {
  const legal = getLegalActions(state);
  if (legal.length === 0) return null;
  const pid = actingPlayerId(state);
  const cash = state.players[pid].cash;
  const buffer = BUFFER[level];
  const find = (type) => legal.find((a) => a.type === type);
  const all = (type) => legal.filter((a) => a.type === type);

  switch (state.phase) {
    case PHASE.ROLL:
      return find('USE_JAIL_CARD') ?? find('ROLL_DICE');

    case PHASE.BUY: {
      const tile = TILES[state.pendingTile];
      const buy = find('BUY');
      if (buy && (cash - tile.price >= buffer / 2 || completesSet(state, pid, tile))) return buy;
      return find('DECLINE_BUY');
    }

    case PHASE.AUCTION: {
      const tile = TILES[state.auction.tileId];
      const value = tile.price * AGGRESSION[level] * (completesSet(state, pid, tile) ? 1.5 : 1);
      const maxBid = Math.min(cash - buffer / 4, value);
      const bid = find('BID');
      return bid && bid.amount <= maxBid ? bid : find('PASS');
    }

    case PHASE.TRADE: {
      const accept = find('ACCEPT_TRADE');
      if (accept && tradeScore(state, pid, state.trade, level) >= TRADE_MARGIN[level]) return accept;
      return find('DECLINE_TRADE');
    }

    case PHASE.DEBT: {
      const pay = find('PAY_DEBT');
      if (pay) return pay;
      const sell = all('SELL_BUILDING')[0];
      if (sell) return sell;
      const mortgages = all('MORTGAGE').sort(
        (a, b) => mortgageValue(TILES[b.tileId]) - mortgageValue(TILES[a.tileId]));
      return mortgages[0] ?? find('DECLARE_BANKRUPTCY');
    }

    case PHASE.ACTION: {
      if (level !== 'easy' && state.rules.tradesEnabled && state.tradesThisTurn === 0) {
        const idea = findTradeIdea(state, pid, level, buffer);
        if (idea) return { type: 'PROPOSE_TRADE', trade: idea };
      }
      const builds = all('BUILD')
        .filter((a) => cash - houseCostOf(state, TILES[a.tileId]) >= buffer)
        .sort((a, b) => TILES[a.tileId].houseCost - TILES[b.tileId].houseCost);
      if (builds[0]) return builds[0];
      const un = cash >= buffer * 3 ? all('UNMORTGAGE')[0] : undefined;
      return un ?? find('END_TURN');
    }
    default:
      return legal[0];
  }
}
