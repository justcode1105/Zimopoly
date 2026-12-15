// Pre-match lobby. House rules are only ever changed here, and only take effect when EVERY player
// approves the exact proposal. The match is then created with a hash-stamped approval record.
//
//   lobby = createLobby([{name:'Tendai'},{name:'Rudo'},{name:'Bot', isBot:true}])
//   lobby = lobbyReducer(lobby, { type:'PROPOSE_RULES', proposerId:0, preset:'party' })
//   lobby = lobbyReducer(lobby, { type:'VOTE', playerId:1, vote:'approve' })      // ...everyone votes
//   game  = startMatch(lobby, seed)
//
// Lobby actions: PROPOSE_RULES {proposerId, patch | preset, source?, text?, explanation?}, VOTE {playerId, vote},
//   WITHDRAW {playerId}, ADD_PLAYER {name,isBot}, REMOVE_PLAYER {playerId}, START
import {
  DEFAULT_RULES, PRESETS, normalizeRules, diffRules, rulesHash, isDefaultRules,
} from './houseRules.js';
import { proposeRulesFromText } from './ruleAi.js';
import { createGame } from './reducer.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

const note = (lobby, code, extra = {}) => ({ ...lobby, notice: { code, ...extra } });
const ids = (lobby) => lobby.players.map((p) => p.id);

export function createLobby(players = [], options = {}) {
  let lobby = {
    players: [], rules: DEFAULT_RULES, rulesSource: 'default', approvedBy: [], proposal: null, history: [],
    status: 'setup', options: { botsAutoApprove: options.botsAutoApprove ?? true }, nextProposalId: 1, notice: null,
  };
  for (const p of players) lobby = lobbyReducer(lobby, { type: 'ADD_PLAYER', ...p });
  return lobby;
}

function freshVotes(lobby, proposerId, preApproved = []) {
  const votes = {};
  for (const p of lobby.players) {
    votes[p.id] = preApproved.includes(p.id) || p.id === proposerId || (p.isBot && lobby.options.botsAutoApprove)
      ? 'approve' : null;
  }
  return votes;
}

// Resolve the open proposal if it has been rejected or fully approved.
function settle(lobby) {
  const p = lobby.proposal;
  if (!p) return lobby;
  const record = (status, by) => ({ id: p.id, kind: p.kind, status, source: p.source, proposerId: p.proposerId, changes: p.changes, by });
  const rejecters = Object.entries(p.votes).filter(([, v]) => v === 'reject').map(([id]) => Number(id));
  if (rejecters.length) {
    const reverted = p.kind === 'reconfirm';
    return {
      ...lobby, proposal: null, history: [...lobby.history, record('rejected', rejecters)],
      rules: reverted ? DEFAULT_RULES : lobby.rules,
      rulesSource: reverted ? 'default' : lobby.rulesSource,
      approvedBy: reverted ? [] : lobby.approvedBy,
      notice: { code: reverted ? 'rulesResetToDefault' : 'proposalRejected', by: rejecters },
    };
  }
  if (lobby.players.every((pl) => p.votes[pl.id] === 'approve')) {
    return {
      ...lobby, proposal: null, history: [...lobby.history, record('approved', ids(lobby))],
      rules: p.rules, rulesSource: p.kind === 'reconfirm' ? lobby.rulesSource : p.source,
      approvedBy: ids(lobby), notice: { code: 'rulesApproved' },
    };
  }
  return lobby;
}

function openProposal(lobby, spec) {
  const baseline = spec.kind === 'reconfirm' ? DEFAULT_RULES : lobby.rules;
  const proposal = {
    id: lobby.nextProposalId, kind: spec.kind, proposerId: spec.proposerId ?? null, source: spec.source,
    text: spec.text ?? '', explanation: spec.explanation ?? '', understood: spec.understood ?? [],
    unrecognized: spec.unrecognized ?? [], rejectedItems: spec.rejectedItems ?? [],
    rules: spec.rules, hash: rulesHash(spec.rules), changes: diffRules(baseline, spec.rules),
    votes: freshVotes(lobby, spec.proposerId ?? null, spec.preApproved ?? []),
  };
  return settle({ ...lobby, proposal, nextProposalId: lobby.nextProposalId + 1, notice: null });
}

export function canStart(lobby) {
  if (lobby.status !== 'setup') return { ok: false, reason: 'alreadyStarted' };
  if (lobby.players.length < MIN_PLAYERS) return { ok: false, reason: 'notEnoughPlayers' };
  if (lobby.players.length > MAX_PLAYERS) return { ok: false, reason: 'tooManyPlayers' };
  if (lobby.proposal) return { ok: false, reason: 'proposalPending' };
  if (!isDefaultRules(lobby.rules) && !ids(lobby).every((id) => lobby.approvedBy.includes(id)))
    return { ok: false, reason: 'rulesNotApproved' };
  return { ok: true };
}

export function lobbyReducer(lobby, action) {
  const base = { ...lobby, notice: null };
  switch (action.type) {
    case 'PROPOSE_RULES': {
      if (base.status !== 'setup') return note(base, 'matchStarted');
      if (!base.players.some((p) => p.id === action.proposerId)) return note(base, 'unknownPlayer');
      if (base.proposal) return note(base, 'proposalOpen');
      let patch = action.patch ?? {};
      let from = base.rules;
      if (action.preset) {
        const preset = PRESETS[action.preset];
        if (!preset) return note(base, 'unknownPreset');
        patch = preset.rules;
        from = DEFAULT_RULES; // presets replace the whole ruleset
      }
      const norm = normalizeRules(patch, from);
      if (diffRules(base.rules, norm.rules).length === 0) return note(base, 'noChanges', { rejected: norm.rejected });
      return openProposal(base, {
        kind: 'change', proposerId: action.proposerId, rules: norm.rules, rejectedItems: norm.rejected,
        source: action.source ?? (action.preset ? 'preset' : 'manual'), text: action.text,
        explanation: action.preset ? PRESETS[action.preset].description : action.explanation,
        understood: action.understood, unrecognized: action.unrecognized,
      });
    }

    case 'VOTE': {
      const p = base.proposal;
      if (!p) return note(base, 'noProposal');
      if (!base.players.some((pl) => pl.id === action.playerId)) return note(base, 'unknownPlayer');
      if (action.vote !== 'approve' && action.vote !== 'reject') return note(base, 'badVote');
      return settle({ ...base, proposal: { ...p, votes: { ...p.votes, [action.playerId]: action.vote } } });
    }

    case 'WITHDRAW': {
      const p = base.proposal;
      if (!p || p.kind !== 'change' || p.proposerId !== action.playerId) return note(base, 'cannotWithdraw');
      return {
        ...base, proposal: null,
        history: [...base.history, { id: p.id, kind: p.kind, status: 'withdrawn', source: p.source, proposerId: p.proposerId, changes: p.changes, by: [action.playerId] }],
      };
    }

    case 'ADD_PLAYER': {
      if (base.status !== 'setup') return note(base, 'matchStarted');
      if (base.players.length >= MAX_PLAYERS) return note(base, 'lobbyFull');
      const name = String(action.name ?? '').trim().slice(0, 24) || `Player ${base.players.length + 1}`;
      const player = { id: base.players.length, name, isBot: !!action.isBot };
      let next = { ...base, players: [...base.players, player] };
      if (next.proposal) {
        // the newcomer must approve too: keep the proposal, reset votes (proposer and bots re-approve)
        next = settle({ ...next, proposal: { ...next.proposal, votes: freshVotes(next, next.proposal.proposerId) } });
      } else if (!isDefaultRules(next.rules)) {
        // existing players already approved these rules; the newcomer must consent as well
        next = openProposal(next, {
          kind: 'reconfirm', proposerId: null, rules: next.rules, source: next.rulesSource,
          explanation: 'A player joined: please confirm the house rules.', preApproved: base.players.map((p) => p.id),
        });
      }
      return next;
    }

    case 'REMOVE_PLAYER': {
      if (base.status !== 'setup') return note(base, 'matchStarted');
      if (!base.players.some((p) => p.id === action.playerId)) return note(base, 'unknownPlayer');
      const map = new Map();
      const players = base.players.filter((p) => p.id !== action.playerId).map((p, i) => { map.set(p.id, i); return { ...p, id: i }; });
      let next = { ...base, players, approvedBy: base.approvedBy.filter((id) => map.has(id)).map((id) => map.get(id)) };
      const p = base.proposal;
      if (p) {
        if (p.proposerId === action.playerId) {
          next = { ...next, proposal: null, history: [...next.history, { id: p.id, kind: p.kind, status: 'cancelled', source: p.source, proposerId: p.proposerId, changes: p.changes, by: [] }] };
        } else {
          const votes = {};
          for (const [oldId, v] of Object.entries(p.votes)) if (map.has(Number(oldId))) votes[map.get(Number(oldId))] = v;
          next = settle({ ...next, proposal: { ...p, proposerId: p.proposerId === null ? null : map.get(p.proposerId), votes } });
        }
      }
      return next;
    }

    case 'START': {
      const can = canStart(base);
      if (!can.ok) return note(base, can.reason);
      return { ...base, status: 'started' };
    }

    default:
      return base;
  }
}

// Ask the rule assistant (offline interpreter or an AI provider) and open a proposal from its answer.
// The proposal still needs every player's approval.
export async function proposeWithAssistant(lobby, { proposerId, text, provider = null }) {
  const result = await proposeRulesFromText(text, { base: lobby.rules, provider });
  const next = lobbyReducer(lobby, {
    type: 'PROPOSE_RULES', proposerId, patch: result.patch, text,
    source: result.source === 'ai' ? 'ai' : 'assistant',
    explanation: result.explanation, understood: result.understood, unrecognized: result.unrecognized,
  });
  return { lobby: next, result };
}

// Summary for an approval dialog.
export function describeProposal(lobby) {
  const p = lobby.proposal;
  if (!p) return null;
  const name = (id) => lobby.players.find((pl) => pl.id === id)?.name ?? `Player ${id}`;
  return {
    id: p.id, kind: p.kind, source: p.source, text: p.text, explanation: p.explanation,
    proposedBy: p.proposerId === null ? 'System' : name(p.proposerId),
    changes: p.changes, refusedItems: p.rejectedItems, unrecognized: p.unrecognized,
    approved: lobby.players.filter((pl) => p.votes[pl.id] === 'approve').map((pl) => pl.name),
    waitingFor: lobby.players.filter((pl) => p.votes[pl.id] === null).map((pl) => pl.name),
    hash: p.hash,
  };
}

// Creates the game. Throws unless the lobby is ready and every player approved the active rules.
export function startMatch(lobby, seed = Date.now() >>> 0) {
  const can = canStart(lobby);
  if (!can.ok) throw new Error(`Cannot start match: ${can.reason}`);
  return createGame(
    lobby.players.map((p) => ({ name: p.name, isBot: p.isBot })), seed,
    { rules: lobby.rules, approval: { hash: rulesHash(lobby.rules), approvedBy: ids(lobby), source: lobby.rulesSource } });
}
