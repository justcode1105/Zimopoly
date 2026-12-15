import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import {
  actingPlayerId,
  canMortgage,
  canUnmortgage,
  chooseAction,
  createGame,
  gameReducer,
  getLegalActions,
  GROUPS,
  houseCostOf,
  mortgageValue,
  PHASE,
  TILES,
  TILE_BY_ID,
  validateTradeProposal,
} from './engine/index.js'

const TOKENS = [
  { icon: '◆', color: '#ef6b67' },
  { icon: '▲', color: '#2da89a' },
  { icon: '●', color: '#3c78a8' },
  { icon: '★', color: '#dfaa30' },
  { icon: '■', color: '#8a62a8' },
  { icon: '✿', color: '#5d9f55' },
]
const TILE_ICONS = {
  rank: '/icons/game/station.png',
  jail: '/icons/game/jail.png',
  gotolockup: '/icons/game/jail.png',
  freeparking: '/icons/game/braai.png',
}
const SAVE_KEY = 'zimopoly-save-v1'

function tilePosition(id) {
  if (id === 0) return [11, 11]
  if (id <= 9) return [11, 11 - id]
  if (id === 10) return [11, 1]
  if (id <= 19) return [11 - (id - 10), 1]
  if (id === 20) return [1, 1]
  if (id <= 29) return [1, id - 19]
  if (id === 30) return [1, 11]
  return [id - 29, 11]
}

function readSavedGame() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY))
    return saved?.players && saved?.properties && saved?.rules && saved?.phase ? saved : null
  } catch {
    return null
  }
}

function Setup({ onStart, savedGame, onResume }) {
  const [humanCount, setHumanCount] = useState(1)
  const [botCount, setBotCount] = useState(3)

  const start = () => {
    const players = [
      ...Array.from({ length: humanCount }, (_, id) => ({ name: `Player ${id + 1}` })),
      ...Array.from({ length: botCount }, (_, id) => ({ name: `Bot ${id + 1}`, isBot: true })),
    ]
    onStart(players)
  }
  const hasEnoughPlayers = humanCount + botCount >= 2
  const totalPlayers = humanCount + botCount

  return (
    <main className="setup-screen">
      <div className="setup-brand">
        <div className="brand-mark">Z</div>
        <p>ZIMOPOLY</p>
        <span>Zimbabwe's property game</span>
      </div>
      <section className="setup-card" aria-label="Game setup">
        <p className="eyebrow">NEW GAME</p>
        <h1>Pass &amp; Play</h1>
        <div className="field">
          <label>Human players <strong>{humanCount}</strong></label>
          <input
            type="range"
            min="1"
            max={6 - botCount}
            value={humanCount}
            onChange={(event) => setHumanCount(Number(event.target.value))}
          />
        </div>
        <div className="field">
          <label>Bot opponents <strong>{botCount}</strong></label>
          <input
            type="range"
            min="0"
            max={6 - humanCount}
            value={botCount}
            onChange={(event) => setBotCount(Number(event.target.value))}
          />
        </div>
        <div className="token-row" aria-label={`${totalPlayers} players`}>
          {Array.from({ length: totalPlayers }, (_, id) => (
            <span className="token-option" key={id} style={{ '--token': TOKENS[id].color }}>
              {TOKENS[id].icon}
            </span>
          ))}
        </div>
        {!hasEnoughPlayers && <p className="setup-hint">Add a bot to play with one human player.</p>}
        <button className="primary-button setup-start" type="button" disabled={!hasEnoughPlayers} onClick={start}>
          Start Game
        </button>
        {savedGame && <button className="resume-button" type="button" onClick={onResume}>Resume saved game</button>}
      </section>
    </main>
  )
}

function Board({ state, activity, onTileClick }) {
  return (
    <section className="board" aria-label="Zimopoly game board">
      {TILES.map((tile) => {
        const [row, col] = tilePosition(tile.id)
        const edge = tile.id >= 1 && tile.id <= 9
          ? 'bottom'
          : tile.id >= 11 && tile.id <= 19
            ? 'left'
            : tile.id >= 21 && tile.id <= 29
              ? 'top'
              : tile.id >= 31 && tile.id <= 39
                ? 'right'
                : 'corner'
        const deed = state.properties[tile.id]
        const groupColor = tile.group ? GROUPS[tile.group]?.color : null
        const icon = TILE_ICONS[tile.type]
        return (
          <button
            type="button"
            className={`tile tile-${tile.type} tile-edge-${edge}`}
            style={{
              gridRow: row,
              gridColumn: col,
              '--group': groupColor ?? 'transparent',
            }}
            key={tile.id}
            onClick={() => onTileClick(tile)}
            aria-label={`${tile.name}${tile.price ? `, $${tile.price}` : ''}`}
          >
            {groupColor && <span className="group-bar" />}
            <span className="tile-face">
              <span className="tile-name">{tile.name}</span>
              {icon && <img className="tile-icon" src={icon} alt="" aria-hidden="true" draggable="false" />}
              {tile.price && <span className="tile-price">${tile.price}</span>}
            </span>
            {activity?.tile === tile.id && (
              <span key={activity.id} className={`tile-activity tile-activity-${activity.type}`} aria-hidden="true" />
            )}
            {deed?.houses > 0 && (
              <span className={`buildings ${deed.houses === 5 ? 'has-hotel' : ''}`} aria-label={deed.houses === 5 ? 'Hotel' : `${deed.houses} houses`}>
                {Array.from({ length: deed.houses === 5 ? 1 : deed.houses }, (_, index) => <i key={index} />)}
              </span>
            )}
            {deed?.mortgaged && <span className="mortgage-mark">M</span>}
            <span className="tile-tokens">
              {state.players.map((player) => player.position === tile.id && !player.bankrupt && (
                <span key={player.id} className="board-token" style={{ '--token-color': TOKENS[player.id].color }} title={player.name}>
                  {TOKENS[player.id].icon}
                </span>
              ))}
            </span>
            {deed?.owner !== null && deed?.owner !== undefined && (
              <span className="owner-dot" style={{ background: TOKENS[deed.owner].color }} />
            )}
          </button>
        )
      })}
      <div className="board-center">
        <div className="board-decks" aria-hidden="true">
          <div className="board-deck deck-chance"><span>?</span><strong>CHANCE</strong></div>
          <div className="board-deck deck-community"><span>✦</span><strong>COMMUNITY<br />CHEST</strong></div>
        </div>
        <div className="board-title">
          <p>THE ZIMBABWE EDITION</p>
          <h2>ZIMOPOLY</h2>
        </div>
        {state.dice.some(Boolean) && <Dice dice={state.dice} />}
      </div>
    </section>
  )
}

function Dice({ dice }) {
  return (
    <div className="dice" aria-label={`Dice: ${dice[0]} and ${dice[1]}`}>
      {dice.map((value, index) => (
        <span className={`die die-${value}`} key={`${index}-${value}`}>
          {Array.from({ length: 9 }, (_, pip) => <i key={pip} />)}
        </span>
      ))}
    </div>
  )
}

function App() {
  const [offlineReady, setOfflineReady] = useState(false)
  const [updateReady, setUpdateReady] = useState(false)
  const [applyUpdate, setApplyUpdate] = useState(null)
  const [savedGame] = useState(readSavedGame)
  const [screen, setScreen] = useState('setup')
  const [selectedTile, setSelectedTile] = useState(null)
  const [selectedPlayer, setSelectedPlayer] = useState(null)
  const [state, setState] = useState(null)

  useEffect(() => {
    if (screen === 'game' && state) localStorage.setItem(SAVE_KEY, JSON.stringify(state))
  }, [screen, state])

  useEffect(() => {
    const handleOffline = () => setOfflineReady(true)
    const handleUpdate = (event) => {
      setUpdateReady(true)
      setApplyUpdate(() => event.detail.updateSW)
    }
    window.addEventListener('pwa-offline-ready', handleOffline)
    window.addEventListener('pwa-update-available', handleUpdate)
    return () => {
      window.removeEventListener('pwa-offline-ready', handleOffline)
      window.removeEventListener('pwa-update-available', handleUpdate)
    }
  }, [])

  if (screen === 'setup') {
    return (
      <>
        <Setup
          onStart={(players) => {
            setState(createGame(players))
            setScreen('game')
          }}
          savedGame={savedGame}
          onResume={() => { setState(savedGame); setScreen('game') }}
        />
        <PwaStatus offlineReady={offlineReady} updateReady={updateReady} applyUpdate={applyUpdate} />
      </>
    )
  }

  return (
    <>
      <GameScreen
        state={state}
        setState={setState}
        onExit={() => setScreen('setup')}
        selectedTile={selectedTile}
        setSelectedTile={setSelectedTile}
        selectedPlayer={selectedPlayer}
        setSelectedPlayer={setSelectedPlayer}
      />
      <PwaStatus offlineReady={offlineReady} updateReady={updateReady} applyUpdate={applyUpdate} />
    </>
  )
}

function PwaStatus({ offlineReady, updateReady, applyUpdate }) {
  const [dismissed, setDismissed] = useState(false)
  if (dismissed || (!offlineReady && !updateReady)) return null

  return (
    <div className="pwa-toast" role="status">
      <span>{updateReady ? 'A new Zimopoly update is ready.' : 'Zimopoly is ready for offline play.'}</span>
      {updateReady && applyUpdate && <button type="button" onClick={() => applyUpdate(true)}>Update</button>}
      <button className="pwa-dismiss" type="button" aria-label="Dismiss" onClick={() => setDismissed(true)}>×</button>
    </div>
  )
}

function GameScreen({ state, setState, onExit, selectedTile, setSelectedTile, selectedPlayer, setSelectedPlayer }) {
  const [tradeOpen, setTradeOpen] = useState(false)
  const [dismissedLockupEvent, setDismissedLockupEvent] = useState(null)
  const [activity, setActivity] = useState(null)
  const actorId = actingPlayerId(state)
  const actor = state.players[actorId]
  const currentPlayer = state.players[state.currentPlayer]
  const actorTile = TILE_BY_ID[actor.position]
  const legalActions = getLegalActions(state)
  const lastEvent = state.log.at(-1)
  const previousEvent = useRef(lastEvent)
  const actionSeat = actorId === 4 ? 'bottom-center' : actorId === 5 ? 'top-center' : ['bottom-right', 'bottom-left', 'top-left', 'top-right'][actorId]

  const act = useCallback((action) => {
    setState((current) => gameReducer(current, action))
  }, [setState])

  useEffect(() => {
    if (!actor?.isBot || state.phase === PHASE.GAME_OVER) return
    const timer = setTimeout(() => {
      const action = chooseAction(state, 'normal')
      if (action) act(action)
    }, 550)
    return () => clearTimeout(timer)
  }, [state, actor?.isBot, act])

  useEffect(() => {
    if (lastEvent?.key !== 'wentToLockup') return
    const timer = setTimeout(() => setDismissedLockupEvent(lastEvent), 2600)
    return () => clearTimeout(timer)
  }, [lastEvent])

  useEffect(() => {
    const previousIndex = state.log.indexOf(previousEvent.current)
    const newEvents = previousIndex < 0
      ? (lastEvent !== previousEvent.current ? [lastEvent] : [])
      : state.log.slice(previousIndex + 1)
    previousEvent.current = lastEvent
    const event = [...newEvents].reverse().find(({ key }) =>
      ['bought', 'auctionWon', 'soldBuilding', 'mortgaged', 'paidRent', 'moved'].includes(key),
    )
    if (!event) return

    const playerName = state.players[event.player]?.name
    const tile = TILE_BY_ID[event.tile ?? event.to]
    let text
    switch (event.key) {
      case 'bought':
        text = `${playerName} bought ${tile.name} for $${event.amount}`
        break
      case 'auctionWon':
        text = `${playerName} won ${tile.name} for $${event.amount}`
        break
      case 'soldBuilding':
        text = `${playerName} sold a building at ${tile.name} for $${event.amount}`
        break
      case 'mortgaged':
        text = `${playerName} mortgaged ${tile.name} for $${event.amount}`
        break
      case 'paidRent':
        text = `${playerName} paid $${event.amount} rent to ${state.players[event.owner].name} at ${tile.name}`
        break
      case 'moved':
        text = `${playerName} moved to ${tile.name}`
        break
    }
    const type = {
      bought: 'bought',
      auctionWon: 'bought',
      soldBuilding: 'sold',
      mortgaged: 'sold',
      paidRent: 'rent',
      moved: 'move',
    }[event.key]
    const nextActivity = {
      id: `${event.turn}-${state.log.length}`,
      tile: event.tile ?? event.to,
      type,
      text,
    }
    setActivity(nextActivity)
    const timer = setTimeout(() => setActivity(null), 2100)
    return () => clearTimeout(timer)
  }, [lastEvent, state.log, state.players])

  const notice = lastEvent?.key === 'wentToLockup' && dismissedLockupEvent !== lastEvent ? 'Wasungwa!' : ''
  const actionFor = (type) => legalActions.find((action) => action.type === type)
  const ownableTiles = (playerId) => TILES.filter((tile) => state.properties[tile.id]?.owner === playerId)

  return (
    <main className="game-shell">
      <header className="game-header">
        <button className="back-button" type="button" aria-label="Exit game" onClick={onExit}>‹</button>
        <div className="game-logo"><span>Z</span> ZIMOPOLY</div>
        <span className="round-label">ROUND {state.round}</span>
      </header>

      <div className={`game-layout turn-seat-${actionSeat}`}>
        <div className="board-stage">
          <Board state={state} activity={activity} onTileClick={setSelectedTile} />
          <div className="player-seats" aria-label="Player cards outside the board">
            {state.players.map((player) => (
              <button
                type="button"
                key={player.id}
                className={`player-seat seat-${player.id % 4} ${player.id === 4 ? 'seat-extra-bottom' : ''} ${player.id === 5 ? 'seat-extra-top' : ''} ${player.id === actorId ? 'active' : ''} ${player.bankrupt ? 'bankrupt' : ''}`}
                style={{ '--token': TOKENS[player.id].color }}
                onClick={() => setSelectedPlayer(player.id)}
                aria-label={`View ${player.name}`}
              >
                <span className="player-avatar">{TOKENS[player.id].icon}</span>
                <span className="seat-name">{player.name}</span>
                <span className="seat-cash">${player.cash}</span>
              </button>
            ))}
          </div>
        </div>
        <section className={`turn-controls turn-controls-${actionSeat}`} aria-label="Turn actions">
          <div className="turn-summary">
            <span className="live-token" style={{ '--token': TOKENS[actorId].color }}>{TOKENS[actorId].icon}</span>
            <div><small>{state.phase === PHASE.TRADE ? 'TRADE OFFER FOR' : 'NOW PLAYING'}</small><strong>{actor.name}</strong></div>
            <span className="turn-cash">${actor.cash}</span>
            <span className="landed-name">{actorTile.name}</span>
            <Dice dice={state.dice} />
          </div>
          <div className="action-buttons">
            {state.phase === PHASE.ROLL && actionFor('ROLL_DICE') && (
              <button className="primary-button" type="button" onClick={() => act({ type: 'ROLL_DICE' })}>Roll dice</button>
            )}
            {state.phase === PHASE.ROLL && actionFor('PAY_JAIL_FINE') && (
              <button className="secondary-button" type="button" onClick={() => act({ type: 'PAY_JAIL_FINE' })}>Pay Lockup fine</button>
            )}
            {state.phase === PHASE.ROLL && actionFor('USE_JAIL_CARD') && (
              <button className="secondary-button" type="button" onClick={() => act({ type: 'USE_JAIL_CARD' })}>Use Lockup card</button>
            )}
            {state.phase === PHASE.BUY && (
              <>
                <button className="primary-button" type="button" disabled={!actionFor('BUY')} onClick={() => act({ type: 'BUY' })}>
                  Buy for ${TILE_BY_ID[state.pendingTile].price}
                </button>
                <button className="secondary-button" type="button" onClick={() => act({ type: 'DECLINE_BUY' })}>Decline / auction</button>
              </>
            )}
            {state.phase === PHASE.AUCTION && (
              <>
                {actionFor('BID') && <button className="primary-button" type="button" onClick={() => act(actionFor('BID'))}>Bid ${actionFor('BID').amount}</button>}
                <button className="secondary-button" type="button" onClick={() => act({ type: 'PASS' })}>Pass</button>
              </>
            )}
            {state.phase === PHASE.TRADE && (
              <>
                <div className="trade-summary">A trade offer is waiting for {actor.name}.</div>
                <button className="primary-button" type="button" disabled={!actionFor('ACCEPT_TRADE')} onClick={() => act({ type: 'ACCEPT_TRADE', playerId: actorId })}>Accept trade</button>
                <button className="secondary-button" type="button" onClick={() => act({ type: 'DECLINE_TRADE', playerId: actorId })}>Decline</button>
              </>
            )}
            {state.phase === PHASE.DEBT && (
              <>
                {actionFor('PAY_DEBT') && <button className="primary-button" type="button" onClick={() => act({ type: 'PAY_DEBT' })}>Pay debt ${state.debt.amount}</button>}
                <button className="secondary-button" type="button" onClick={() => act({ type: 'DECLARE_BANKRUPTCY' })}>Declare bankruptcy</button>
                <span className="trade-summary">Open property cards to sell buildings or mortgage deeds.</span>
              </>
            )}
            {state.phase === PHASE.ACTION && (
              <>
                <button className="primary-button" type="button" onClick={() => act({ type: 'END_TURN' })}>
                  {state.rollAgain ? 'Roll again' : 'End turn'}
                </button>
                <button className="secondary-button" type="button" disabled={!currentPlayer || currentPlayer.isBot} onClick={() => setTradeOpen(true)}>
                  Propose trade
                </button>
              </>
            )}
            {state.phase === PHASE.ROLL && !currentPlayer.isBot && (
              <button className="secondary-button" type="button" onClick={() => setTradeOpen(true)}>Propose trade</button>
            )}
            {state.phase === PHASE.GAME_OVER && (
              <div className="game-over">
                <strong>{state.players[state.winner]?.name} wins!</strong>
                <button className="secondary-button" type="button" onClick={onExit}>Back to setup</button>
              </div>
            )}
          </div>
        </section>
      </div>

      {notice && <div className="game-notice" role="status">{notice}</div>}
      {activity && <div className={`activity-toast activity-${activity.type}`} role="status">{activity.text}</div>}
      {selectedTile && (
        <PropertyDetails
          tile={selectedTile}
          state={state}
          legalActions={legalActions}
          actorId={actorId}
          onAct={act}
          onClose={() => setSelectedTile(null)}
        />
      )}
      {selectedPlayer !== null && (
        <PlayerDetails
          player={state.players[selectedPlayer]}
          tiles={ownableTiles(selectedPlayer)}
          state={state}
          onTileClick={(tile) => { setSelectedPlayer(null); setSelectedTile(tile) }}
          onClose={() => setSelectedPlayer(null)}
        />
      )}
      {tradeOpen && (
        <TradeDialog
          state={state}
          onPropose={(trade, error) => {
            if (error) return error
            act({ type: 'PROPOSE_TRADE', trade })
            setTradeOpen(false)
            return ''
          }}
          onClose={() => setTradeOpen(false)}
        />
      )}
    </main>
  )
}

function PropertyDetails({ tile, state, legalActions, actorId, onAct, onClose }) {
  const deed = state.properties[tile.id]
  const owner = deed?.owner === null || deed?.owner === undefined ? null : state.players[deed.owner]
  const groupColor = tile.group ? GROUPS[tile.group]?.color : null
  const action = (type) => legalActions.find((entry) => entry.type === type && entry.tileId === tile.id)
  const streetRents = tile.type === 'property' ? tile.rent : null
  const rankRent = tile.type === 'rank' ? [25, 50, 100, 200] : null
  const mortgage = deed && tile.price ? mortgageValue(tile) : null
  const rentRows = streetRents
    ? [
      { label: 'Base rent', value: `$${streetRents[0]}` },
      { label: 'Full street', value: `$${streetRents[0] * (state.rules.doubleRentOnSet ? 2 : 1)}` },
      ...streetRents.slice(1, 5).map((rent, index) => ({
        label: `${index + 1} ${index === 0 ? 'house' : 'houses'}`,
        value: `$${rent}`,
      })),
      { label: 'Hotel', value: `$${streetRents[5]}` },
    ]
    : rankRent
      ? rankRent.map((rent, index) => ({
        label: `${index + 1} ${index === 0 ? 'rank' : 'ranks'}`,
        value: `$${rent}`,
      }))
      : tile.type === 'utility'
        ? [
          { label: '1 utility', value: '4× dice roll' },
          { label: 'Both utilities', value: '10× dice roll' },
        ]
        : []
  const category = tile.type === 'property'
    ? `${tile.group} neighbourhood`
    : tile.type === 'rank'
      ? 'Transport link'
      : tile.type === 'utility'
        ? 'Essential service'
        : 'Board space'
  const accentColor = groupColor ?? (tile.type === 'rank' ? '#d9a83b' : tile.type === 'utility' ? '#3d8b7b' : '#a92f45')

  return (
    <div className="sheet-backdrop" role="presentation" onClick={onClose}>
      <article className="property-sheet deed-sheet" role="dialog" aria-modal="true" aria-label={`${tile.name} property card`} onClick={(event) => event.stopPropagation()}>
        <div className="sheet-grip" />
        <div className="deed-topline">
          <span className="deed-mark">Z</span>
          <span>Zimbabwe property ledger</span>
          <span className="deed-index">DEED {String(tile.id + 1).padStart(2, '0')}</span>
        </div>
        <div className="deed-heading">
          <span className="deed-accent" style={{ background: accentColor }} />
          <div className="deed-heading-copy">
            <span className="deed-category">{category}</span>
            <h2>{tile.name}</h2>
          </div>
        </div>
        {owner && <p className="owner-label">Owned by {owner.name}{deed.mortgaged ? ' · Mortgaged' : ''}</p>}
        {rentRows.length > 0 && (
          <>
            <div className="deed-section-heading">
              <h3>Rent schedule</h3>
              <span>Collected on arrival</span>
            </div>
            <div className="rent-table deed-rents">
              {rentRows.map(({ label, value }) => (
                <div className="deed-rent" key={label}><span>{label}</span><strong>{value}</strong></div>
              ))}
            </div>
          </>
        )}
        {(tile.price || mortgage !== null) && (
          <div className="deed-stats">
            {tile.price && <div className="deed-value deed-buy"><span>Purchase price</span><strong>${tile.price}</strong></div>}
            {mortgage !== null && <div className="deed-value deed-mortgage"><span>Mortgage value</span><strong>${mortgage}</strong></div>}
          </div>
        )}
        {deed && deed.owner === actorId && (
          <div className="sheet-actions">
            {action('BUILD') && <button type="button" onClick={() => onAct({ type: 'BUILD', tileId: tile.id })}>
              Build {deed.houses === 4 ? 'hotel' : 'house'} · ${houseCostOf(state, tile)}
            </button>}
            {action('SELL_BUILDING') && <button type="button" onClick={() => onAct({ type: 'SELL_BUILDING', tileId: tile.id })}>Sell building</button>}
            {action('MORTGAGE') && canMortgage(state, actorId, tile.id).ok && <button type="button" onClick={() => onAct({ type: 'MORTGAGE', tileId: tile.id })}>Mortgage</button>}
            {action('UNMORTGAGE') && canUnmortgage(state, actorId, tile.id).ok && <button type="button" onClick={() => onAct({ type: 'UNMORTGAGE', tileId: tile.id })}>Unmortgage</button>}
          </div>
        )}
        <button className="sheet-close" type="button" onClick={onClose}>Close</button>
      </article>
    </div>
  )
}

function PlayerDetails({ player, tiles, state, onTileClick, onClose }) {
  return (
    <div className="sheet-backdrop" role="presentation" onClick={onClose}>
      <article className="player-sheet" role="dialog" aria-modal="true" aria-label={`${player.name} player card`} onClick={(event) => event.stopPropagation()}>
        <div className="sheet-grip" />
        <div className="player-sheet-title">
          <span className="player-avatar" style={{ '--token': TOKENS[player.id].color }}>{TOKENS[player.id].icon}</span>
          <h2>{player.name}</h2>
        </div>
        <p className="balance-line">Balance <strong>${player.cash}</strong></p>
        <h3>Properties owned <span>{tiles.length}</span></h3>
        {tiles.length === 0
          ? <p className="empty-properties">No properties yet.</p>
          : <div className="player-properties">{tiles.map((tile) => {
            const deed = state.properties[tile.id]
            return (
              <button type="button" key={tile.id} onClick={() => onTileClick(tile)}>
                <span className="property-swatch" style={{ background: tile.group ? GROUPS[tile.group]?.color : '#66756b' }} />
                <strong>{tile.name}</strong>
                <small>{deed.mortgaged ? 'Mortgaged' : deed.houses ? `${deed.houses === 5 ? 'Hotel' : `${deed.houses} houses`}` : 'Clear'}</small>
              </button>
            )
          })}</div>}
        <button className="sheet-close" type="button" onClick={onClose}>Close</button>
      </article>
    </div>
  )
}

function TradeDialog({ state, onPropose, onClose }) {
  const [to, setTo] = useState(state.players.find((player) => player.id !== state.currentPlayer && !player.bankrupt)?.id ?? 0)
  const [offerCash, setOfferCash] = useState('0')
  const [requestCash, setRequestCash] = useState('0')
  const [offerTiles, setOfferTiles] = useState([])
  const [requestTiles, setRequestTiles] = useState([])
  const [error, setError] = useState('')
  const offered = TILES.filter((tile) => state.properties[tile.id]?.owner === state.currentPlayer)
  const requested = TILES.filter((tile) => state.properties[tile.id]?.owner === Number(to))

  const toggleTile = (ids, setIds, id) => setIds(ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id])
  const submit = (event) => {
    event.preventDefault()
    const trade = {
      from: state.currentPlayer,
      to: Number(to),
      offer: { cash: Number(offerCash), tiles: offerTiles, jailCards: 0 },
      request: { cash: Number(requestCash), tiles: requestTiles, jailCards: 0 },
    }
    const validation = validateTradeProposal(state, trade)
    if (!validation.ok) {
      setError(`Trade cannot be sent: ${validation.reason}.`)
      return
    }
    onPropose(trade, '')
  }

  return (
    <div className="sheet-backdrop" role="presentation" onClick={onClose}>
      <form className="trade-sheet" role="dialog" aria-modal="true" aria-label="Propose a trade" onClick={(event) => event.stopPropagation()} onSubmit={submit}>
        <div className="sheet-grip" />
        <h2>Propose a trade</h2>
        <label className="trade-field">Trade with
          <select value={to} onChange={(event) => { setTo(Number(event.target.value)); setRequestTiles([]) }}>
            {state.players.filter((player) => player.id !== state.currentPlayer && !player.bankrupt).map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
          </select>
        </label>
        <div className="trade-columns">
          <TradeSide title="You offer" cash={offerCash} onCashChange={setOfferCash} tiles={offered} selected={offerTiles} onToggle={(id) => toggleTile(offerTiles, setOfferTiles, id)} />
          <TradeSide title="You request" cash={requestCash} onCashChange={setRequestCash} tiles={requested} selected={requestTiles} onToggle={(id) => toggleTile(requestTiles, setRequestTiles, id)} />
        </div>
        {error && <p className="trade-error" role="alert">{error}</p>}
        <div className="sheet-actions">
          <button type="submit">Send offer</button>
          <button type="button" className="trade-cancel" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  )
}

function TradeSide({ title, cash, onCashChange, tiles, selected, onToggle }) {
  return (
    <fieldset className="trade-side">
      <legend>{title}</legend>
      <label>Cash
        <input type="number" min="0" step="1" value={cash} onChange={(event) => onCashChange(event.target.value)} />
      </label>
      <span className="trade-property-label">Cards / properties</span>
      {tiles.length === 0 && <small className="empty-properties">No properties available</small>}
      {tiles.map((tile) => (
        <label className="trade-property" key={tile.id}>
          <input type="checkbox" checked={selected.includes(tile.id)} onChange={() => onToggle(tile.id)} />
          <span>{tile.name}</span>
        </label>
      ))}
    </fieldset>
  )
}

export default App
