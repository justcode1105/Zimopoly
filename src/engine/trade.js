// Player-to-player trades: properties, cash and Lockup-escape cards.
// trade = { from, to, offer: {cash, tiles[], jailCards}, request: {cash, tiles[], jailCards} }
//   offer   = what `from` gives;  request = what `from` asks of `to`.
import { TILES, isOwnable } from './board.js';
import { PHASE } from './phases.js';
import { setPlayer, addCash, setProp, activePlayers } from './util.js';
import { groupTiles, mortgageFee } from './rules.js';

export const MAX_TRADES_PER_TURN = 3;

const no = (reason) => ({ ok: false, reason });

export const normalizeSide = (s = {}) => ({
  cash: s.cash ?? 0,
  tiles: [...(s.tiles ?? [])],
  jailCards: s.jailCards ?? 0,
});
export const normalizeTrade = (t) => ({
  from: t.from, to: t.to, offer: normalizeSide(t.offer), request: normalizeSide(t.request),
});

const feesFor = (state, tileIds) => {
  let fee = 0;
  for (const id of tileIds) if (state.properties[id].mortgaged) fee += mortgageFee(TILES[id], state.rules.mortgageInterestPct);
  return fee;
};

// Validates the contents of a trade (not whose turn it is).
export function validateTradeContent(state, trade) {
  if (!state.rules.tradesEnabled) return no('tradesDisabled');
  const { from, to, offer, request } = normalizeTrade(trade);
  const a = state.players[from];
  const b = state.players[to];
  if (!a || !b || from === to || a.bankrupt || b.bankrupt) return no('badPlayers');

  for (const [giver, side] of [[a, offer], [b, request]]) {
    if (!Number.isInteger(side.cash) || side.cash < 0 || side.cash > giver.cash) return no('badCash');
    if (!Number.isInteger(side.jailCards) || side.jailCards < 0 || side.jailCards > giver.getOutCards.length)
      return no('badJailCards');
    if (new Set(side.tiles).size !== side.tiles.length) return no('duplicateTile');
    for (const id of side.tiles) {
      const tile = TILES[id];
      if (!tile || !isOwnable(tile) || state.properties[id].owner !== giver.id) return no('notOwned');
      if (tile.type === 'property' && groupTiles(tile.group).some((t) => state.properties[t.id].houses > 0))
        return no('sellBuildingsFirst');
    }
  }
  const empty = (s) => s.cash === 0 && s.tiles.length === 0 && s.jailCards === 0;
  if (empty(offer) && empty(request)) return no('emptyTrade');

  const feeA = feesFor(state, request.tiles); // `from` receives request.tiles
  const feeB = feesFor(state, offer.tiles);   // `to` receives offer.tiles
  if (a.cash - offer.cash + request.cash - feeA < 0) return no('cannotAffordFees');
  if (b.cash - request.cash + offer.cash - feeB < 0) return no('cannotAffordFees');
  return { ok: true, fees: { [from]: feeA, [to]: feeB } };
}

// Validates proposing a trade right now (turn, phase, per-turn limit).
export function validateTradeProposal(state, trade) {
  if (state.phase !== PHASE.ROLL && state.phase !== PHASE.ACTION) return no('wrongPhase');
  if (trade.from !== state.currentPlayer) return no('notYourTurn');
  if (state.tradesThisTurn >= MAX_TRADES_PER_TURN) return no('tooManyTrades');
  return validateTradeContent(state, trade);
}

export function applyTrade(state, trade, fees = {}) {
  const { from, to, offer, request } = normalizeTrade(trade);
  let s = state;
  const moveSide = (giver, receiver, side) => {
    s = addCash(addCash(s, giver, -side.cash), receiver, side.cash);
    for (const id of side.tiles) s = setProp(s, id, { owner: receiver });
    if (side.jailCards > 0) {
      const g = s.players[giver].getOutCards;
      s = setPlayer(s, giver, { getOutCards: g.slice(0, g.length - side.jailCards) });
      s = setPlayer(s, receiver, { getOutCards: [...s.players[receiver].getOutCards, ...g.slice(g.length - side.jailCards)] });
    }
  };
  moveSide(from, to, offer);
  moveSide(to, from, request);
  for (const [pid, fee] of Object.entries(fees)) if (fee > 0) s = addCash(s, Number(pid), -fee);
  return s;
}

export const tradeParticipantsActive = (state, trade) =>
  activePlayers(state).some((p) => p.id === trade.from) && activePlayers(state).some((p) => p.id === trade.to);
