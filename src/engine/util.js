// Small immutable state helpers shared by engine modules.
export const setPlayer = (s, id, patch) => ({
  ...s, players: s.players.map((p) => (p.id === id ? { ...p, ...patch } : p)),
});
export const addCash = (s, id, amount) => setPlayer(s, id, { cash: s.players[id].cash + amount });
export const setProp = (s, tileId, patch) => ({
  ...s, properties: { ...s.properties, [tileId]: { ...s.properties[tileId], ...patch } },
});
export const logEvent = (s, key, data = {}) => ({
  ...s, log: [...s.log.slice(-199), { turn: s.turn, key, ...data }],
});
export const activePlayers = (s) => s.players.filter((p) => !p.bankrupt);
