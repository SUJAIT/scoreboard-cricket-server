/**
 * Pure cricket rules. No database, no express: easy to unit test.
 *
 * Input conventions (what the umpire taps on the phone):
 *  - runs  : runs RUN by the batsmen on this delivery (0-7). For a wide it is the extra runs
 *            beyond the 1 penalty run. For a no ball it is the runs off the bat.
 *  - extra : 'none' | 'wide' | 'noball' | 'bye' | 'legbye'
 */
import { AppError } from '../../errors/AppError';

export type ExtraType = 'none' | 'wide' | 'noball' | 'bye' | 'legbye';
export type WicketKind =
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'run_out'
  | 'stumped'
  | 'hit_wicket'
  | 'obstructing_field';

/** Dismissals that count as a wicket for the bowler. */
export const BOWLER_WICKETS: WicketKind[] = ['bowled', 'caught', 'lbw', 'stumped', 'hit_wicket'];
const WIDE_ALLOWED: WicketKind[] = ['stumped', 'run_out', 'hit_wicket', 'obstructing_field'];
const FREE_HIT_ALLOWED: WicketKind[] = ['run_out', 'obstructing_field'];
/** Only these can dismiss the non-striker. */
const NON_STRIKER_OUT: WicketKind[] = ['run_out', 'obstructing_field'];

export interface DeliveryInput {
  runs: number;
  extra: ExtraType;
  boundary?: boolean;
  wicket?: { kind: WicketKind; playerOut?: string; fielder?: string } | null;
}

export interface Crease {
  striker: string | null;
  nonStriker: string | null;
  bowler: string | null;
  lastOverBowler: string | null;
}

export interface Delivery {
  runs: number;
  extra: ExtraType;
  extraRuns: number;
  runsOffBat: number;
  totalRuns: number;
  isLegal: boolean;
  isBoundary: boolean;
  wicket: { kind: WicketKind; playerOut: string; fielder: string | null } | null;
}

export interface BallLike {
  inningsNo: number;
  seq: number;
  over: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  runs: number;
  extra: ExtraType;
  extraRuns: number;
  runsOffBat: number;
  totalRuns: number;
  isLegal: boolean;
  isBoundary: boolean;
  wicket?: { kind: WicketKind; playerOut: string; fielder?: string | null } | null;
}

export interface Totals {
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: { wides: number; noBalls: number; byes: number; legByes: number };
}

export const formatOvers = (legalBalls: number): string => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

/**
 * The next delivery is a free hit after a no ball. A wide does not use the free hit up,
 * only a fair delivery (or another no ball, which gives a new free hit) does.
 */
export function isFreeHit(balls: Pick<BallLike, 'extra'>[]): boolean {
  for (let i = balls.length - 1; i >= 0; i--) {
    if (balls[i].extra === 'noball') return true;
    if (balls[i].extra !== 'wide') return false;
  }
  return false;
}

/** Validates one delivery and works out runs / extras / legality. */
export function resolveDelivery(input: DeliveryInput, crease: Crease, freeHit = false): Delivery {
  if (!crease.striker || !crease.nonStriker) {
    throw new AppError(409, 'Select the new batsman first', 'NEED_BATSMAN');
  }
  if (!crease.bowler) {
    throw new AppError(409, 'Select the bowler for this over first', 'NEED_BOWLER');
  }

  const { runs, extra } = input;
  if (!Number.isInteger(runs) || runs < 0 || runs > 7) {
    throw new AppError(400, 'Runs must be a whole number from 0 to 7');
  }

  const isLegal = extra !== 'wide' && extra !== 'noball';
  const extraRuns = isLegal ? 0 : 1;
  const runsOffBat = extra === 'none' || extra === 'noball' ? runs : 0;
  const totalRuns = runs + extraRuns;
  const isBoundary = runsOffBat > 0 && (runs === 4 || runs === 6) && input.boundary !== false;

  let wicket: Delivery['wicket'] = null;
  if (input.wicket) {
    const kind = input.wicket.kind;
    if (extra === 'wide' && !WIDE_ALLOWED.includes(kind)) {
      throw new AppError(400, `Cannot be ${kind.replace('_', ' ')} on a wide`);
    }
    if ((extra === 'noball' || freeHit) && !FREE_HIT_ALLOWED.includes(kind)) {
      throw new AppError(400, `Cannot be ${kind.replace('_', ' ')} on a ${freeHit ? 'free hit' : 'no ball'}`);
    }
    const playerOut = input.wicket.playerOut ?? crease.striker;
    if (playerOut !== crease.striker && playerOut !== crease.nonStriker) {
      throw new AppError(400, 'The dismissed player must be one of the two batsmen at the crease');
    }
    if (playerOut === crease.nonStriker && !NON_STRIKER_OUT.includes(kind)) {
      throw new AppError(400, 'Only a run out can dismiss the non-striker');
    }
    wicket = { kind, playerOut, fielder: input.wicket.fielder?.trim() || null };
  }

  return { runs, extra, extraRuns, runsOffBat, totalRuns, isLegal, isBoundary, wicket };
}

/** Crease after the delivery: strike rotation, dismissed batsman leaves, over end. */
export function nextCrease(crease: Crease, d: Delivery, legalBallsBefore: number): Crease {
  let striker = crease.striker;
  let nonStriker = crease.nonStriker;

  if (d.runs % 2 === 1) [striker, nonStriker] = [nonStriker, striker];

  if (d.wicket) {
    if (striker === d.wicket.playerOut) striker = null;
    else if (nonStriker === d.wicket.playerOut) nonStriker = null;
  }

  let bowler = crease.bowler;
  let lastOverBowler = crease.lastOverBowler;
  if (d.isLegal && (legalBallsBefore + 1) % 6 === 0) {
    [striker, nonStriker] = [nonStriker, striker];
    lastOverBowler = bowler;
    bowler = null;
  }

  return { striker, nonStriker, bowler, lastOverBowler };
}

/** Totals are always recomputed from the ball log, so undo / correction can never drift. */
export function summarize(balls: Pick<BallLike, 'totalRuns' | 'isLegal' | 'extra' | 'runs' | 'wicket'>[]): Totals {
  const t: Totals = { runs: 0, wickets: 0, legalBalls: 0, extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 } };
  for (const b of balls) {
    t.runs += b.totalRuns;
    if (b.wicket) t.wickets += 1;
    if (b.isLegal) t.legalBalls += 1;
    if (b.extra === 'wide') t.extras.wides += 1 + b.runs;
    else if (b.extra === 'noball') t.extras.noBalls += 1;
    else if (b.extra === 'bye') t.extras.byes += b.runs;
    else if (b.extra === 'legbye') t.extras.legByes += b.runs;
  }
  return t;
}

export type EndCheck = {
  totals: Totals;
  overs: number;
  battingPlayers: number;
  inningsNo: number;
  target: number | null;
};

/** Returns why the innings is over, or null if play continues. */
export function checkInningsEnd(c: EndCheck): 'all_out' | 'overs_complete' | 'target_reached' | null {
  if (c.inningsNo === 2 && c.target !== null && c.totals.runs >= c.target) return 'target_reached';
  if (c.totals.wickets >= Math.max(1, c.battingPlayers - 1)) return 'all_out';
  if (c.totals.legalBalls >= c.overs * 6) return 'overs_complete';
  return null;
}

export interface ResultInput {
  overs: number;
  first: { battingTeamName: string; runs: number };
  second: { battingTeamName: string; battingTeam: 'A' | 'B'; runs: number; wickets: number; legalBalls: number; battingPlayers: number; target: number };
  firstTeam: 'A' | 'B';
}

export function computeResult(r: ResultInput): { winner: 'A' | 'B' | 'tie'; text: string } {
  const { first, second } = r;
  if (second.runs >= second.target) {
    const wicketsLeft = Math.max(1, second.battingPlayers - 1) - second.wickets;
    const ballsLeft = r.overs * 6 - second.legalBalls;
    const w = `${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    const left = ballsLeft > 0 ? ` (${ballsLeft} ball${ballsLeft === 1 ? '' : 's'} left)` : '';
    return { winner: second.battingTeam, text: `${second.battingTeamName} won by ${w}${left}` };
  }
  if (second.runs === first.runs) return { winner: 'tie', text: 'Match tied' };
  const margin = first.runs - second.runs;
  return {
    winner: r.firstTeam,
    text: `${first.battingTeamName} won by ${margin} run${margin === 1 ? '' : 's'}`,
  };
}
