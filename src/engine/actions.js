// Lists every legal action for whoever must act now. Used by the UI (enable/disable buttons) and by bots.
// PROPOSE_TRADE is not listed (infinite space): build a trade and check it with validateTradeProposal().
import { TILES } from './board.js';
import { PHASE } from './phases.js';
import { canBuild, canSellBuilding, canMortgage, canUnmortgage } from './rules.js';
import { validateTradeContent } from './trade.js';

// Who must act: usually the current player; in an auction the bidder; in a trade the other party.
export function actingPlayerId(state) {
  if (state.phase === PHASE.AUCTION) return state.auction.bidders[state.auction.turnIdx];
  if (state.phase === PHASE.TRADE) return state.trade.to;
  return state.currentPlayer;
}

function manage(state, pid, kinds) {
  const out = [];
  for (const t of TILES) {
    if (kinds.includes('BUILD') && canBuild(state, pid, t.id).ok) out.push({ type: 'BUILD', tileId: t.id });
    if (kinds.includes('SELL_BUILDING') && canSellBuilding(state, pid, t.id).ok) out.push({ type: 'SELL_BUILDING', tileId: t.id });
    if (kinds.includes('MORTGAGE') && canMortgage(state, pid, t.id).ok) out.push({ type: 'MORTGAGE', tileId: t.id });
    if (kinds.includes('UNMORTGAGE') && canUnmortgage(state, pid, t.id).ok) out.push({ type: 'UNMORTGAGE', tileId: t.id });
  }
  return out;
}

export function getLegalActions(state) {
  if (state.phase === PHASE.GAME_OVER) return [];
  const pid = actingPlayerId(state);
  const p = state.players[pid];
  const all = ['BUILD', 'SELL_BUILDING', 'MORTGAGE', 'UNMORTGAGE'];

  switch (state.phase) {
    case PHASE.ROLL: {
      const out = [{ type: 'ROLL_DICE' }];
      if (p.inJail && p.cash >= state.rules.jailFine) out.push({ type: 'PAY_JAIL_FINE' });
      if (p.inJail && p.getOutCards.length) out.push({ type: 'USE_JAIL_CARD' });
      return [...out, ...manage(state, pid, all)];
    }
    case PHASE.BUY: {
      const out = [{ type: 'DECLINE_BUY' }];
      if (p.cash >= TILES[state.pendingTile].price) out.unshift({ type: 'BUY' });
      return out;
    }
    case PHASE.AUCTION: {
      const out = [{ type: 'PASS' }];
      const min = state.auction.currentBid + state.rules.auctionStep;
      if (p.cash >= min) out.unshift({ type: 'BID', amount: min });
      return out;
    }
    case PHASE.TRADE: {
      const out = [{ type: 'DECLINE_TRADE' }];
      if (validateTradeContent(state, state.trade).ok) out.unshift({ type: 'ACCEPT_TRADE' });
      return out;
    }
    case PHASE.DEBT: {
      const out = [];
      if (p.cash >= state.debt.amount) out.push({ type: 'PAY_DEBT' });
      out.push(...manage(state, pid, ['SELL_BUILDING', 'MORTGAGE']), { type: 'DECLARE_BANKRUPTCY' });
      return out;
    }
    case PHASE.ACTION:
      return [{ type: 'END_TURN' }, ...manage(state, pid, all)];
    default:
      return [];
  }
}
