import crypto from 'crypto';
import { Types } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { makeShareId } from '../../utils/shareId';
import { liveHub } from '../live/live.hub';
import { Ball } from '../scoring/ball.model';
import { buildScorecards } from '../scoring/scorecard';
import { IMatch, ITeam, MatchStatus, TeamKey } from './match.interface';
import { Match } from './match.model';
import {
  getSnapshot,
  loadAllBalls,
  loadOwnedMatch,
  MatchDoc,
  otherTeam,
  plain,
  respond,
  toSummary,
} from './match.helpers';
import { CreateMatchInput, ListQuery, OpenersInput, TossInput, UpdateMatchInput } from './match.validation';

const ACTIVE: MatchStatus[] = ['setup', 'toss_done', 'live', 'innings_break'];
const newPlayerId = () => new Types.ObjectId().toString();

const buildTeam = (
  input: { name?: string; players?: (string | null)[] } | undefined,
  fallbackName: string,
  defaultCount: number,
): ITeam => {
  const names: (string | null)[] = input?.players?.length
    ? input.players
    : Array.from({ length: defaultCount }, () => null);
  return {
    name: input?.name?.trim() || fallbackName,
    players: names.map((n, i) => ({ id: newPlayerId(), name: n?.trim() || `Player ${i + 1}` })),
  };
};

const createMatch = async (uid: string, p: CreateMatchInput) => {
  const count = p.playersPerTeam ?? 11;
  const teams = { A: buildTeam(p.teamA, 'Team A', count), B: buildTeam(p.teamB, 'Team B', count) };
  if (teams.A.name.toLowerCase() === teams.B.name.toLowerCase()) {
    throw new AppError(400, 'The two teams need different names');
  }

  const doc = {
    owner: uid,
    title: p.title?.trim() || `${teams.A.name} vs ${teams.B.name}`,
    venue: p.venue?.trim() || null,
    overs: p.overs,
    settings: {
      maxOversPerBowler: p.settings?.maxOversPerBowler ?? null,
      freeHitOnNoBall: p.settings?.freeHitOnNoBall ?? true,
    },
    teams,
  };

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const m = await Match.create({ ...doc, shareId: makeShareId() });
      return respond(m);
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e; // only retry on a shareId clash
    }
  }
  throw new AppError(500, 'Could not create the match, please try again');
};

const listMatches = async (uid: string, q: ListQuery) => {
  const filter: Record<string, unknown> = { owner: uid };
  if (q.status === 'active') filter.status = { $in: ACTIVE };
  else if (q.status) filter.status = q.status;

  const [items, total] = await Promise.all([
    Match.find(filter)
      .sort({ updatedAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean<IMatch[]>(),
    Match.countDocuments(filter),
  ]);
  return { items: items.map(toSummary), meta: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) } };
};

const getMatch = async (uid: string, id: string) => getSnapshot(await loadOwnedMatch(uid, id));

const getScorecard = async (uid: string, id: string) => {
  const m = await loadOwnedMatch(uid, id);
  return buildScorecards(plain(m), await loadAllBalls(m._id));
};

const updateMatch = async (uid: string, id: string, p: UpdateMatchInput) => {
  const m = await loadOwnedMatch(uid, id);
  const beforeStart = m.status === 'setup' || m.status === 'toss_done';

  if (p.freeHitOnNoBall !== undefined && !beforeStart) {
    throw new AppError(409, 'The free-hit rule can only be changed before the match starts');
  }
  if (p.overs !== undefined && p.overs !== m.overs && !beforeStart) {
    if (m.status !== 'live' && m.status !== 'innings_break') {
      throw new AppError(409, 'Overs can only be changed while the match is being played');
    }
    // never at or below what the innings in progress has already bowled: it must still have a ball to play
    const bowled = m.innings.find((i) => i.status === 'in_progress')?.legalBalls ?? 0;
    if (p.overs * 6 <= bowled) {
      throw new AppError(409, `${Math.floor(bowled / 6)}.${bowled % 6} overs are already bowled. Choose more than ${Math.floor(bowled / 6)} overs.`);
    }
  }
  if (p.title !== undefined) m.title = p.title;
  if (p.venue !== undefined) m.venue = p.venue;
  if (p.overs !== undefined) m.overs = p.overs;
  if (p.maxOversPerBowler !== undefined) m.settings.maxOversPerBowler = p.maxOversPerBowler;
  if (p.freeHitOnNoBall !== undefined) m.settings.freeHitOnNoBall = p.freeHitOnNoBall;
  if (p.teamAName !== undefined) m.teams.A.name = p.teamAName;
  if (p.teamBName !== undefined) m.teams.B.name = p.teamBName;
  if (m.teams.A.name.toLowerCase() === m.teams.B.name.toLowerCase()) {
    throw new AppError(400, 'The two teams need different names');
  }
  if (p.isPublic !== undefined) {
    m.isPublic = p.isPublic;
    if (!p.isPublic) liveHub.closeRoom(m.shareId);
  }
  m.markModified('teams');
  await m.save();
  return respond(m);
};

const regenerateShareLink = async (uid: string, id: string) => {
  const m = await loadOwnedMatch(uid, id);
  liveHub.closeRoom(m.shareId);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      m.shareId = makeShareId();
      await m.save();
      return respond(m);
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
    }
  }
  throw new AppError(500, 'Could not create a new link, please try again');
};

const deleteMatch = async (uid: string, id: string) => {
  const m = await loadOwnedMatch(uid, id);
  liveHub.closeRoom(m.shareId);
  await Ball.deleteMany({ match: m._id });
  await m.deleteOne();
  return null;
};

// ---------------- players ----------------
const addPlayer = async (uid: string, id: string, team: TeamKey, name?: string | null) => {
  const m = await loadOwnedMatch(uid, id);
  if (m.status === 'completed' || m.status === 'abandoned') throw new AppError(409, 'This match is finished');
  const players = m.teams[team].players;
  if (players.length >= 25) throw new AppError(409, 'A team can have at most 25 players');
  players.push({ id: newPlayerId(), name: name?.trim() || `Player ${players.length + 1}` });
  m.markModified('teams');
  await m.save();
  return respond(m);
};

const renamePlayer = async (uid: string, id: string, playerId: string, name: string) => {
  const m = await loadOwnedMatch(uid, id);
  const player = [...m.teams.A.players, ...m.teams.B.players].find((p) => p.id === playerId);
  if (!player) throw new AppError(404, 'Player not found');
  player.name = name;
  m.markModified('teams');
  await m.save();
  return respond(m);
};

/**
 * Remove a player who has not taken part yet (added by mistake, or did not turn up).
 * Anyone who has batted, bowled, been dismissed or taken a catch stays, because the scorecard depends on them.
 */
const removePlayer = async (uid: string, id: string, playerId: string) => {
  const m = await loadOwnedMatch(uid, id);
  if (m.status === 'completed' || m.status === 'abandoned') throw new AppError(409, 'This match is finished');
  const team = (['A', 'B'] as TeamKey[]).find((k) => m.teams[k].players.some((p) => p.id === playerId));
  if (!team) throw new AppError(404, 'Player not found');
  const players = m.teams[team].players;
  const index = players.findIndex((p) => p.id === playerId);
  const player = players[index];
  if (players.length <= 2) throw new AppError(409, 'A team needs at least 2 players');

  const atWork = m.innings.some((i) => i.striker === playerId || i.nonStriker === playerId || i.bowler === playerId);
  const played =
    atWork ||
    (await Ball.exists({
      match: m._id,
      $or: [
        { striker: playerId },
        { nonStriker: playerId },
        { bowler: playerId },
        { 'wicket.playerOut': playerId },
        { 'wicket.fielder': player.name },
      ],
    }));
  if (played) {
    throw new AppError(409, `${player.name} has already played in this match, so cannot be removed. You can rename the player instead.`);
  }

  players.splice(index, 1);
  m.markModified('teams');
  await m.save();
  return respond(m);
};

// ---------------- toss & start ----------------
const doToss = async (uid: string, id: string, p: TossInput) => {
  const m = await loadOwnedMatch(uid, id);
  if (m.status !== 'setup' && m.status !== 'toss_done') throw new AppError(409, 'The toss is already done');

  let wonBy: TeamKey;
  let coin: 'heads' | 'tails' | null = null;
  if (p.mode === 'app') {
    coin = crypto.randomInt(2) === 0 ? 'heads' : 'tails';
    wonBy = coin === 'heads' ? 'A' : 'B'; // Team A calls heads
  } else {
    wonBy = p.wonBy!;
  }

  m.toss = { mode: p.mode, coin, wonBy, decision: p.decision ?? null };
  m.battingFirst = p.decision ? (p.decision === 'bat' ? wonBy : otherTeam(wonBy)) : null;
  m.status = p.decision ? 'toss_done' : 'setup';
  await m.save();
  return respond(m);
};

const tossDecision = async (uid: string, id: string, decision: 'bat' | 'bowl') => {
  const m = await loadOwnedMatch(uid, id);
  if (!m.toss.wonBy) throw new AppError(409, 'Do the toss first');
  if (m.status !== 'setup' && m.status !== 'toss_done') throw new AppError(409, 'The match has already started');
  m.toss.decision = decision;
  m.battingFirst = decision === 'bat' ? m.toss.wonBy : otherTeam(m.toss.wonBy);
  m.status = 'toss_done';
  await m.save();
  return respond(m);
};

/** Opens innings `no` with the two openers and the opening bowler. */
const openInnings = (m: MatchDoc, no: 1 | 2, o: OpenersInput) => {
  const battingTeam = no === 1 ? m.battingFirst! : otherTeam(m.battingFirst!);
  const bowlingTeam = otherTeam(battingTeam);
  const has = (team: TeamKey, pid: string) => m.teams[team].players.some((p) => p.id === pid);

  if (o.nonStriker && o.striker === o.nonStriker) throw new AppError(400, 'Pick two different batsmen');
  if (!has(battingTeam, o.striker) || (o.nonStriker && !has(battingTeam, o.nonStriker))) {
    throw new AppError(400, `Batsmen must be from ${m.teams[battingTeam].name}`);
  }
  if (!has(bowlingTeam, o.bowler)) throw new AppError(400, `The bowler must be from ${m.teams[bowlingTeam].name}`);

  m.innings.push({
    no,
    battingTeam,
    bowlingTeam,
    status: 'in_progress',
    striker: o.striker,
    nonStriker: o.nonStriker ?? null,
    bowler: o.bowler,
    lastOverBowler: null,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    target: no === 2 ? m.innings[0].runs + 1 : null,
    endReason: null,
  });
  m.currentInnings = no;
  m.status = 'live';
};

const startMatch = async (uid: string, id: string, o: OpenersInput) => {
  const m = await loadOwnedMatch(uid, id);
  if (m.status !== 'toss_done' || !m.battingFirst) throw new AppError(409, 'Finish the toss first');
  openInnings(m, 1, o);
  await m.save();
  return respond(m);
};

const startNextInnings = async (uid: string, id: string, o: OpenersInput) => {
  const m = await loadOwnedMatch(uid, id);
  if (m.status !== 'innings_break') throw new AppError(409, 'The first innings is not finished yet');
  openInnings(m, 2, o);
  await m.save();
  return respond(m);
};

export const MatchServices = {
  createMatch,
  listMatches,
  getMatch,
  getScorecard,
  updateMatch,
  regenerateShareLink,
  deleteMatch,
  addPlayer,
  renamePlayer,
  removePlayer,
  doToss,
  tossDecision,
  startMatch,
  startNextInnings,
};
