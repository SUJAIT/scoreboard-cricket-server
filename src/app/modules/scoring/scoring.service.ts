import { AppError } from '../../errors/AppError';
import { IInnings } from '../match/match.interface';
import { loadAllBalls, loadOwnedMatch, MatchDoc, plain, respond } from '../match/match.helpers';
import { Ball, IBall } from './ball.model';
import { labelBall, playerNames } from './scorecard';
import {
  checkInningsEnd,
  computeResult,
  Crease,
  isFreeHit,
  nextCrease,
  resolveDelivery,
  summarize,
  Totals,
} from './scoring.engine';
import { AddBallInput } from './scoring.validation';

const liveInnings = (m: MatchDoc): IInnings => {
  if (m.status === 'innings_break') throw new AppError(409, 'Innings break: start the next innings first', 'INNINGS_BREAK');
  if (m.status !== 'live') throw new AppError(409, 'The match is not live', 'NOT_LIVE');
  const inn = m.innings[m.currentInnings - 1];
  if (!inn || inn.status !== 'in_progress') throw new AppError(409, 'This innings is finished', 'NOT_LIVE');
  return inn;
};

/** Copy totals (always recomputed from the ball log) and optionally the crease onto the innings. */
const syncInnings = (inn: IInnings, balls: IBall[], crease?: Crease): Totals => {
  const t = summarize(balls);
  inn.runs = t.runs;
  inn.wickets = t.wickets;
  inn.legalBalls = t.legalBalls;
  inn.extras = t.extras;
  if (crease) {
    inn.striker = crease.striker;
    inn.nonStriker = crease.nonStriker;
    inn.bowler = crease.bowler;
    inn.lastOverBowler = crease.lastOverBowler;
  }
  return t;
};

const finishMatch = (m: MatchDoc) => {
  const [first, second] = m.innings;
  const result = computeResult({
    overs: m.overs,
    firstTeam: first.battingTeam,
    first: { battingTeamName: m.teams[first.battingTeam].name, runs: first.runs },
    second: {
      battingTeamName: m.teams[second.battingTeam].name,
      battingTeam: second.battingTeam,
      runs: second.runs,
      wickets: second.wickets,
      legalBalls: second.legalBalls,
      battingPlayers: m.teams[second.battingTeam].players.length,
      target: second.target ?? first.runs + 1,
    },
  });
  m.status = 'completed';
  m.result = result;
};

const closeInnings = (m: MatchDoc, inn: IInnings, reason: NonNullable<IInnings['endReason']>) => {
  inn.status = 'completed';
  inn.endReason = reason;
  if (inn.no === 1) m.status = 'innings_break';
  else finishMatch(m);
};

const endIfNeeded = (m: MatchDoc, inn: IInnings, totals: Totals) => {
  const reason = checkInningsEnd({
    totals,
    overs: m.overs,
    battingPlayers: m.teams[inn.battingTeam].players.length,
    inningsNo: inn.no,
    target: inn.target,
  });
  if (reason) closeInnings(m, inn, reason);
};

/** Validates + stores one delivery. Does not save the match. */
const applyBall = async (m: MatchDoc, inn: IInnings, input: AddBallInput) => {
  const balls = await Ball.find({ match: m._id, inningsNo: inn.no }).sort({ seq: 1 }).lean<IBall[]>();
  const last = balls[balls.length - 1];
  const freeHit = m.settings.freeHitOnNoBall && isFreeHit(balls);
  const crease: Crease = {
    striker: inn.striker,
    nonStriker: inn.nonStriker,
    bowler: inn.bowler,
    lastOverBowler: inn.lastOverBowler,
  };

  const d = resolveDelivery(input, crease, freeHit);
  const legalBefore = balls.filter((b) => b.isLegal).length;

  const doc = await Ball.create({
    match: m._id,
    inningsNo: inn.no,
    seq: (last?.seq ?? 0) + 1,
    over: Math.floor(legalBefore / 6),
    ballInOver: legalBefore % 6,
    striker: crease.striker,
    nonStriker: crease.nonStriker,
    bowler: crease.bowler,
    ...d,
    before: crease,
    clientId: input.clientId ?? null,
  });
  const ball = doc.toObject() as unknown as IBall;
  return { ball, next: nextCrease(crease, d, legalBefore), all: [...balls, ball] };
};

const addBall = async (uid: string, id: string, input: AddBallInput) => {
  const m = await loadOwnedMatch(uid, id);
  const inn = liveInnings(m);

  // the app retried a request that already went through: just return the current state
  if (input.clientId && (await Ball.exists({ match: m._id, clientId: input.clientId }))) return respond(m);

  const { ball, next, all } = await applyBall(m, inn, input);
  const totals = syncInnings(inn, all, next);
  endIfNeeded(m, inn, totals);
  try {
    await m.save();
  } catch (e) {
    await Ball.deleteOne({ _id: ball._id });
    throw e;
  }
  return respond(m);
};

/** Removes the newest ball and restores the exact state before it. Does not save the match. */
const rollbackLast = async (m: MatchDoc): Promise<IBall> => {
  if (m.currentInnings === 0 || m.status === 'setup' || m.status === 'toss_done' || m.status === 'abandoned') {
    throw new AppError(409, 'No ball to undo');
  }
  let inn = m.innings[m.currentInnings - 1];

  // second innings opened but no ball bowled yet: go back to the first innings
  if (inn.no === 2 && (await Ball.countDocuments({ match: m._id, inningsNo: 2 })) === 0) {
    m.innings.pop();
    m.currentInnings = 1;
    m.status = 'innings_break';
    inn = m.innings[0];
  }

  const last = await Ball.findOne({ match: m._id, inningsNo: inn.no }).sort({ seq: -1 }).lean<IBall>();
  if (!last) throw new AppError(409, 'No ball to undo');
  await Ball.deleteOne({ _id: last._id });

  const rest = await Ball.find({ match: m._id, inningsNo: inn.no }).sort({ seq: 1 }).lean<IBall[]>();
  syncInnings(inn, rest, last.before);
  inn.status = 'in_progress';
  inn.endReason = null;
  m.status = 'live';
  m.currentInnings = inn.no;
  m.result = { winner: null, text: null };
  return last;
};

const undoLast = async (uid: string, id: string) => {
  const m = await loadOwnedMatch(uid, id);
  const last = await rollbackLast(m);
  try {
    await m.save();
  } catch (e) {
    await Ball.create(last);
    throw e;
  }
  return respond(m);
};

/** "Umpire made a wrong decision": replace the newest ball with the right one in a single step. */
const correctLast = async (uid: string, id: string, input: AddBallInput) => {
  const m = await loadOwnedMatch(uid, id);
  const old = await rollbackLast(m);
  try {
    const inn = liveInnings(m);
    const { next, all } = await applyBall(m, inn, input);
    const totals = syncInnings(inn, all, next);
    endIfNeeded(m, inn, totals);
    await m.save();
  } catch (e) {
    // put the original ball back so nothing is lost
    await Ball.deleteOne({ match: m._id, inningsNo: old.inningsNo, seq: old.seq });
    await Ball.create(old);
    throw e;
  }
  return respond(m);
};

const setBatsman = async (uid: string, id: string, playerId: string) => {
  const m = await loadOwnedMatch(uid, id);
  const inn = liveInnings(m);
  if (inn.striker && inn.nonStriker) throw new AppError(409, 'No new batsman is needed right now');
  if (!m.teams[inn.battingTeam].players.some((p) => p.id === playerId)) {
    throw new AppError(400, `Pick a ${m.teams[inn.battingTeam].name} player`);
  }
  if (playerId === inn.striker || playerId === inn.nonStriker) throw new AppError(400, 'This batsman is already at the crease');
  if (await Ball.exists({ match: m._id, inningsNo: inn.no, 'wicket.playerOut': playerId })) {
    throw new AppError(409, 'This batsman is already out');
  }
  if (!inn.striker) inn.striker = playerId;
  else inn.nonStriker = playerId;
  await m.save();
  return respond(m);
};

/**
 * Replace a batsman who is at the crease: the umpire picked the wrong player, or the batsman retires hurt.
 * The new batsman takes the same end (and the strike if it was the striker). Runs already scored stay with
 * the batsman who left; he is not out and can come back later.
 */
const replaceBatsman = async (uid: string, id: string, outPlayerId: string, inPlayerId: string) => {
  const m = await loadOwnedMatch(uid, id);
  const inn = liveInnings(m);
  if (inn.striker !== outPlayerId && inn.nonStriker !== outPlayerId) {
    throw new AppError(400, 'Choose a batsman who is at the crease');
  }
  if (inPlayerId === inn.striker || inPlayerId === inn.nonStriker) {
    throw new AppError(400, 'This batsman is already at the crease');
  }
  if (!m.teams[inn.battingTeam].players.some((p) => p.id === inPlayerId)) {
    throw new AppError(400, `Pick a ${m.teams[inn.battingTeam].name} player`);
  }
  if (await Ball.exists({ match: m._id, inningsNo: inn.no, 'wicket.playerOut': inPlayerId })) {
    throw new AppError(409, 'This batsman is already out');
  }
  if (inn.striker === outPlayerId) inn.striker = inPlayerId;
  else inn.nonStriker = inPlayerId;
  await m.save();
  return respond(m);
};

const setBowler = async (uid: string, id: string, playerId: string, midOver = false) => {
  const m = await loadOwnedMatch(uid, id);
  const inn = liveInnings(m);
  if (!m.teams[inn.bowlingTeam].players.some((p) => p.id === playerId)) {
    throw new AppError(400, `Pick a ${m.teams[inn.bowlingTeam].name} player`);
  }

  const balls = await Ball.find({ match: m._id, inningsNo: inn.no }).select('bowler over isLegal').lean<IBall[]>();
  const overIdx = Math.floor(inn.legalBalls / 6);
  const overStarted = balls.some((b) => b.over === overIdx);
  if (inn.bowler && overStarted && !midOver) {
    throw new AppError(409, 'The over is in progress. Use midOver to replace an injured bowler');
  }
  if (!midOver && playerId === inn.lastOverBowler) {
    throw new AppError(409, 'The same bowler cannot bowl two overs in a row');
  }
  const max = m.settings.maxOversPerBowler;
  if (max !== null && balls.filter((b) => b.bowler === playerId && b.isLegal).length >= max * 6) {
    throw new AppError(409, `A bowler can bowl at most ${max} over${max === 1 ? '' : 's'}`);
  }
  inn.bowler = playerId;
  await m.save();
  return respond(m);
};

/** Fix for "wrong batsman on strike" without touching the ball log. */
const swapStrike = async (uid: string, id: string) => {
  const m = await loadOwnedMatch(uid, id);
  const inn = liveInnings(m);
  if (!inn.striker || !inn.nonStriker) throw new AppError(409, 'Both batsmen must be at the crease');
  [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
  await m.save();
  return respond(m);
};

/** Close the innings early (declared / time up). */
const endInnings = async (uid: string, id: string) => {
  const m = await loadOwnedMatch(uid, id);
  const inn = liveInnings(m);
  syncInnings(inn, await Ball.find({ match: m._id, inningsNo: inn.no }).lean<IBall[]>());
  closeInnings(m, inn, 'declared');
  await m.save();
  return respond(m);
};

const abandon = async (uid: string, id: string, reason?: string) => {
  const m = await loadOwnedMatch(uid, id);
  if (m.status === 'completed' || m.status === 'abandoned') throw new AppError(409, 'The match is already finished');
  m.status = 'abandoned';
  m.result = { winner: 'none', text: reason ? `Match abandoned: ${reason}` : 'Match abandoned' };
  await m.save();
  return respond(m);
};

/** Ball-by-ball log (newest first) for the history / undo screen. */
const ballLog = async (uid: string, id: string, innings?: number) => {
  const m = await loadOwnedMatch(uid, id);
  const names = playerNames(plain(m));
  const all = await loadAllBalls(m._id);
  return all
    .filter((b) => !innings || b.inningsNo === innings)
    .reverse()
    .map((b) => ({
      id: String(b._id),
      inningsNo: b.inningsNo,
      ...labelBall(b, names),
      overText: `${b.over}.${b.ballInOver + 1}`,
      wicket: b.wicket ? { ...b.wicket, playerOutName: names.get(b.wicket.playerOut) ?? '' } : null,
    }));
};

export const ScoringServices = {
  addBall, undoLast, correctLast, setBatsman, replaceBatsman, setBowler, swapStrike, endInnings, abandon, ballLog,
};
