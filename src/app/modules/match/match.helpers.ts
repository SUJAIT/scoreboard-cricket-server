import { HydratedDocument, Types } from 'mongoose';
import config from '../../config';
import { AppError } from '../../errors/AppError';
import { liveHub } from '../live/live.hub';
import { Ball, IBall } from '../scoring/ball.model';
import { buildSnapshot } from '../scoring/scorecard';
import { formatOvers } from '../scoring/scoring.engine';
import { IMatch, TeamKey } from './match.interface';
import { Match } from './match.model';

export type MatchDoc = HydratedDocument<IMatch>;

export const otherTeam = (t: TeamKey): TeamKey => (t === 'A' ? 'B' : 'A');

export const shareUrlOf = (shareId: string): string | undefined =>
  config.public_app_url ? `${config.public_app_url}/live/${shareId}` : undefined;

export const plain = (m: MatchDoc): IMatch => m.toObject() as unknown as IMatch;

export const loadOwnedMatch = async (uid: string, id: string): Promise<MatchDoc> => {
  if (!Types.ObjectId.isValid(id)) throw new AppError(404, 'Match not found');
  const m = await Match.findById(id);
  if (!m) throw new AppError(404, 'Match not found');
  if (m.owner !== uid) throw new AppError(403, 'This match belongs to another scorer');
  return m;
};

export const loadAllBalls = (matchId: unknown): Promise<IBall[]> =>
  Ball.find({ match: matchId }).sort({ inningsNo: 1, seq: 1 }).lean<IBall[]>();

export const getSnapshot = async (m: MatchDoc) =>
  buildSnapshot(plain(m), await loadAllBalls(m._id), shareUrlOf(m.shareId));

/** Builds the fresh snapshot, pushes it to everyone watching live, and returns it to the caller. */
export const respond = async (m: MatchDoc) => {
  const snapshot = await getSnapshot(m);
  liveHub.publish(m.shareId, snapshot);
  return snapshot;
};

/** Short card used in lists (history, live matches). */
export const toSummary = (m: IMatch) => ({
  id: String(m._id),
  shareId: m.shareId,
  shareUrl: shareUrlOf(m.shareId) ?? null,
  title: m.title,
  venue: m.venue,
  status: m.status,
  overs: m.overs,
  teams: { A: { name: m.teams.A.name }, B: { name: m.teams.B.name } },
  innings: m.innings.map((i) => ({
    no: i.no,
    teamName: m.teams[i.battingTeam].name,
    runs: i.runs,
    wickets: i.wickets,
    overs: formatOvers(i.legalBalls),
  })),
  result: m.result,
  createdAt: m.createdAt,
  updatedAt: m.updatedAt,
});
