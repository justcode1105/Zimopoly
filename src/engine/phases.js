export const PHASE = {
  ROLL: 'ROLL',         // current player must roll (may also manage property)
  BUY: 'BUY',           // landed on an unowned tile: buy or decline
  AUCTION: 'AUCTION',   // bidders act in turn
  TRADE: 'TRADE',       // a trade offer awaits the other player
  DEBT: 'DEBT',         // current player owes more than their cash
  ACTION: 'ACTION',     // rolled and resolved: manage property, trade, end turn
  GAME_OVER: 'GAME_OVER',
};
