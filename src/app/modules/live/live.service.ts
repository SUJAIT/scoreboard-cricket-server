import { AppError } from '../../errors/AppError';
import { IMatch } from '../match/match.interface';
import { Match } from '../match/match.model';
import { getSnapshot, loadAllBalls, plain, toSummary } from '../match/match.helpers';
import { buildScorecards } from '../scoring/scorecard';

const findPublic = async (shareId: string) => {
  const m = await Match.findOne({ shareId, isPublic: true });
  if (!m) throw new AppError(404, 'This match link is not available');
  return m;
};

/** Live state + full scorecards: everything the public match page needs in one request. */
const getByShareId = async (shareId: string) => {
  const m = await findPublic(shareId);
  const [snapshot, balls] = await Promise.all([getSnapshot(m), loadAllBalls(m._id)]);
  return { ...snapshot, scorecards: buildScorecards(plain(m), balls) };
};

const getSnapshotByShareId = async (shareId: string) => getSnapshot(await findPublic(shareId));

const listPublic = async (status: 'live' | 'completed', limit: number) => {
  const statuses = status === 'live' ? ['live', 'innings_break'] : ['completed'];
  const items = await Match.find({ isPublic: true, status: { $in: statuses } })
    .sort({ updatedAt: -1 })
    .limit(limit)
    .lean<IMatch[]>();
  return items.map(toSummary);
};

export const LiveServices = { findPublic, getByShareId, getSnapshotByShareId, listPublic };
