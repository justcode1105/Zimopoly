# Zimopoly

Zimopoly is a Zimbabwe-themed property trading game built with React and Vite. Its local rules engine is in
[`src/engine`](./src/engine).

## Run and test

```sh
npm install
npm run dev
npm test
npm run build
```

## Saved game data

The current game state is saved automatically in the browser's `localStorage` under the key
`zimopoly-save-v1`. It is stored locally in the browser profile on that device; the game does not send
save data to a server. Clearing this site's browser storage removes the saved game.

## Playing

Start with one human and at least one bot, or choose multiple human players. Bots take their own turns
automatically. Tap a player token/card around the board to view that player's balance and properties.
Tap any board space for its deed, rent schedule, and available property actions. Players can propose
cash/property trades, which the recipient can accept or decline.

## Icon credits

The board train, jail, and barbecue icons are bundled from Flaticon for offline use:

- Train icon by [Creaticca Creative Agency](https://www.flaticon.com/free-icon/train_335045) (icon 335045).
- Jail icon from [Flaticon](https://www.flaticon.com/free-icon/jail_799634) (icon 799634).
- Barbecue icon by [VectorPortal](https://www.flaticon.com/free-icon/bbq_10738923) (icon 10738923).

These Flaticon assets are subject to their free license and attribution requirements.
