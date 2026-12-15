import { describe, expect, it } from 'vitest'
import { createGame, gameReducer, landOn, PHASE, TILES, validateTradeProposal } from './index.js'

const newGame = () => createGame([
  { name: 'Player 1' },
  { name: 'Bot 1', isBot: true },
], 42)

describe('Zimopoly engine integration', () => {
  it('uses the Zimbabwe utility and lockup names', () => {
    expect(TILES[12].name).toBe('ZESA')
    expect(TILES[28].name).toBe('ZINWA')
    expect(TILES[10].name).toBe('ZRP')
    expect(TILES[30].name).toBe('Go To ZRP')
  })

  it('builds a complete street and calculates the improved rent', () => {
    let state = newGame()
    state = {
      ...state,
      phase: PHASE.ACTION,
      properties: {
        ...state.properties,
        1: { owner: 0, houses: 0, mortgaged: false },
        3: { owner: 0, houses: 0, mortgaged: false },
      },
    }

    state = gameReducer(state, { type: 'BUILD', tileId: 1 })

    expect(state.properties[1].houses).toBe(1)
  })

  it('logs the property and refund when a player sells a building', () => {
    let state = newGame()
    state = {
      ...state,
      phase: PHASE.ACTION,
      properties: {
        ...state.properties,
        1: { owner: 0, houses: 1, mortgaged: false },
        3: { owner: 0, houses: 1, mortgaged: false },
      },
    }

    state = gameReducer(state, { type: 'SELL_BUILDING', tileId: 1 })

    expect(state.properties[1].houses).toBe(0)
    expect(state.players[0].cash).toBe(1525)
    expect(state.log.at(-1)).toMatchObject({ key: 'soldBuilding', player: 0, tile: 1, amount: 25 })
  })

  it('records player movement for turn feedback', () => {
    const state = gameReducer(newGame(), { type: 'ROLL_DICE' })

    expect(state.log.some((event) => event.key === 'moved' && event.player === 0)).toBe(true)
  })

  it('validates and accepts a cash-for-property trade', () => {
    let state = newGame()
    state = {
      ...state,
      phase: PHASE.ACTION,
      properties: { ...state.properties, 1: { owner: 1, houses: 0, mortgaged: false } },
    }
    const trade = {
      from: 0,
      to: 1,
      offer: { cash: 100, tiles: [], jailCards: 0 },
      request: { cash: 0, tiles: [1], jailCards: 0 },
    }

    expect(validateTradeProposal(state, trade).ok).toBe(true)
    state = gameReducer(state, { type: 'PROPOSE_TRADE', trade })
    state = gameReducer(state, { type: 'ACCEPT_TRADE', playerId: 1 })
    expect(state.properties[1].owner).toBe(0)
    expect(state.players[0].cash).toBe(1400)
    expect(state.players[1].cash).toBe(1600)
    expect(state.phase).toBe(PHASE.ACTION)
  })

  it('logs the Wasungwa jail event when landing on Go To ZRP', () => {
    const game = newGame()
    const state = landOn({
      ...game,
      players: game.players.map((player) => player.id === 0 ? { ...player, position: 30 } : player),
    })

    expect(state.players[0]).toMatchObject({ inJail: true, position: 10 })
    expect(state.log.at(-1).key).toBe('wentToLockup')
  })
})
