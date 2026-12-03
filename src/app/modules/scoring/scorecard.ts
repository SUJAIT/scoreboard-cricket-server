/** Pure builders for scorecards and the live snapshot sent to the mobile UI / viewers. */
import type { IInnings, IMatch } from '../match/match.interface';
import { BallLike, BOWLER_WICKETS, formatOvers, isFreeHit, summarize } from './scoring.engine';

export type BallTone = 'dot' | 'runs' | 'boundary' | 'wide' | 'noball' | 'bye' | 'wicket';

export interface BallLabel {
  seq: number;
  over: number;
  label: string;
  tone: BallTone;
  totalRuns: number;
  isLegal: boolean;
  striker: string;
  bowler: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const rate = (runs: number, legalBalls: number) => (legalBalls > 0 ? round2((runs * 6) / legalBalls) : 0);

export function labelBall(b: BallLike, names: Map<string, string>): BallLabel {
  let label: string;
  let tone: BallTone;
  if (b.wicket) {
    label = b.totalRuns > 0 ? `${b.totalRuns}W` : 'W';
    tone = 'wicket';
  } else if (b.extra === 'wide') {
    label = b.runs > 0 ? `${b.runs + 1}Wd` : 'Wd';
    tone = 'wide';
  } else if (b.extra === 'noball') {
    label = b.runs > 0 ? `${b.totalRuns}Nb` : 'Nb';
    tone = 'noball';
  } else if (b.extra === 'bye') {
    label = `${b.runs}B`;
    tone = 'bye';
  } else if (b.extra === 'legbye') {
    label = `${b.runs}Lb`;
    tone = 'bye';
  } else {
    label = String(b.runs);
    tone = b.runs === 0 ? 'dot' : b.isBoundary ? 'boundary' : 'runs';
  }
  return {
    seq: b.seq,
    over: b.over,
    label,
    tone,
    totalRuns: b.totalRuns,
    isLegal: b.isLegal,
    striker: names.get(b.striker) ?? '',
    bowler: names.get(b.bowler) ?? '',
  };
}

export const playerNames = (match: IMatch): Map<string, string> => {
  const m = new Map<string, string>();
  for (const t of [match.teams.A, match.teams.B]) for (const p of t.players) m.set(p.id, p.name);
  return m;
};

const howOut = (b: BallLike, names: Map<string, string>): string => {
  const w = b.wicket!;
  const bowler = names.get(b.bowler) ?? '';
  const fielder = w.fielder || '';
  switch (w.kind) {
    case 'bowled':
      return `b ${bowler}`;
    case 'caught':
      return !fielder || fielder === bowler ? `c & b ${bowler}` : `c ${fielder} b ${bowler}`;
    case 'lbw':
      return `lbw b ${bowler}`;
    case 'stumped':
      return `st ${fielder || 'wk'} b ${bowler}`;
    case 'hit_wicket':
      return `hit wicket b ${bowler}`;
    case 'run_out':
      return fielder ? `run out (${fielder})` : 'run out';
    default:
      return 'obstructing the field';
  }
};

export function battingLine(id: string, balls: BallLike[], names: Map<string, string>) {
  let runs = 0, faced = 0, fours = 0, sixes = 0;
  let out: BallLike | null = null;
  for (const b of balls) {
    if (b.striker === id) {
      runs += b.runsOffBat;
      if (b.extra !== 'wide') faced += 1;
      if (b.isBoundary && b.runsOffBat === 4) fours += 1;
      if (b.isBoundary && b.runsOffBat === 6) sixes += 1;
    }
    if (b.wicket && b.wicket.playerOut === id) out = b;
  }
  return {
    playerId: id,
    name: names.get(id) ?? '',
    runs,
    balls: faced,
    fours,
    sixes,
    strikeRate: faced > 0 ? round2((runs * 100) / faced) : 0,
    isOut: out !== null,
    howOut: out ? howOut(out, names) : null,
  };
}

export function bowlingLine(id: string, balls: BallLike[], names: Map<string, string>) {
  let legal = 0, runs = 0, wickets = 0, wides = 0, noBalls = 0;
  const overs = new Map<number, { legal: number; conceded: number }>();
  for (const b of balls) {
    if (b.bowler !== id) continue;
    const conceded = b.extra === 'bye' || b.extra === 'legbye' ? 0 : b.totalRuns;
    runs += conceded;
    if (b.isLegal) legal += 1;
    if (b.extra === 'wide') wides += 1;
    if (b.extra === 'noball') noBalls += 1;
    if (b.wicket && BOWLER_WICKETS.includes(b.wicket.kind)) wickets += 1;
    const o = overs.get(b.over) ?? { legal: 0, conceded: 0 };
    if (b.isLegal) o.legal += 1;
    o.conceded += conceded;
    overs.set(b.over, o);
  }
  let maidens = 0;
  overs.forEach((o) => {
    if (o.legal === 6 && o.conceded === 0) maidens += 1;
  });
  return {
    playerId: id,
    name: names.get(id) ?? '',
    overs: formatOvers(legal),
    legalBalls: legal,
    maidens,
    runs,
    wickets,
    wides,
    noBalls,
    economy: legal > 0 ? round2((runs * 6) / legal) : 0,
  };
}

/** Full scorecard of one innings. `balls` must be that innings only, in order. */
export function inningsScorecard(match: IMatch, inn: IInnings, balls: BallLike[]) {
  const names = playerNames(match);
  const totals = summarize(balls);
  const battingTeam = match.teams[inn.battingTeam];
  const bowlingTeam = match.teams[inn.bowlingTeam];

  const batted: string[] = [];
  const bowled: string[] = [];
  for (const b of balls) {
    for (const id of [b.striker, b.nonStriker]) if (id && !batted.includes(id)) batted.push(id);
    if (!bowled.includes(b.bowler)) bowled.push(b.bowler);
  }
  // batsmen at the crease who have not faced a ball yet
  for (const id of [inn.striker, inn.nonStriker]) if (id && !batted.includes(id)) batted.push(id);

  const batting = batted.map((id) => {
    const line = battingLine(id, balls, names);
    const lastAtCrease = inn.striker === id || inn.nonStriker === id;
    return {
      ...line,
      atCrease: inn.status === 'in_progress' && lastAtCrease,
      onStrike: inn.status === 'in_progress' && inn.striker === id,
      /** batted, is not out, and left the crease (retired hurt or replaced): can come back later */
      retired: !line.isOut && !lastAtCrease,
    };
  });
  const yetToBat = battingTeam.players.filter((p) => !batted.includes(p.id)).map((p) => ({ playerId: p.id, name: p.name }));

  let runningRuns = 0, wicketNo = 0;
  const fallOfWickets: { wicket: number; runs: number; overs: string; playerOut: string; name: string }[] = [];
  let legalSoFar = 0;
  for (const b of balls) {
    runningRuns += b.totalRuns;
    if (b.isLegal) legalSoFar += 1;
    if (b.wicket) {
      wicketNo += 1;
      fallOfWickets.push({
        wicket: wicketNo,
        runs: runningRuns,
        overs: formatOvers(legalSoFar),
        playerOut: b.wicket.playerOut,
        name: names.get(b.wicket.playerOut) ?? '',
      });
    }
  }

  const overMap = new Map<number, BallLike[]>();
  for (const b of balls) overMap.set(b.over, [...(overMap.get(b.over) ?? []), b]);
  const overs = [...overMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([over, list]) => ({
      over: over + 1,
      bowler: names.get(list[list.length - 1].bowler) ?? '',
      runs: list.reduce((s, b) => s + b.totalRuns, 0),
      wickets: list.filter((b) => b.wicket).length,
      balls: list.map((b) => labelBall(b, names)),
    }));

  return {
    no: inn.no,
    battingTeam: inn.battingTeam,
    battingTeamName: battingTeam.name,
    bowlingTeamName: bowlingTeam.name,
    status: inn.status,
    endReason: inn.endReason,
    target: inn.target,
    runs: totals.runs,
    wickets: totals.wickets,
    overs: formatOvers(totals.legalBalls),
    runRate: rate(totals.runs, totals.legalBalls),
    extras: { ...totals.extras, total: totals.extras.wides + totals.extras.noBalls + totals.extras.byes + totals.extras.legByes },
    batting,
    yetToBat,
    bowling: bowled.map((id) => bowlingLine(id, balls, names)),
    fallOfWickets,
    overByOver: overs,
  };
}

export type PendingAction = 'toss' | 'toss_decision' | 'start_match' | 'start_innings' | 'new_batsman' | 'new_bowler';

/** Compact live state: everything the mobile scoring screen and the public live page need. */
export function buildSnapshot(match: IMatch, allBalls: BallLike[], shareUrl?: string) {
  const names = playerNames(match);
  const ballsOf = (no: number) => allBalls.filter((b) => b.inningsNo === no);

  const inningsSummary = match.innings.map((inn) => {
    const t = summarize(ballsOf(inn.no));
    return {
      no: inn.no,
      battingTeam: inn.battingTeam,
      battingTeamName: match.teams[inn.battingTeam].name,
      bowlingTeamName: match.teams[inn.bowlingTeam].name,
      status: inn.status,
      endReason: inn.endReason,
      runs: t.runs,
      wickets: t.wickets,
      legalBalls: t.legalBalls,
      overs: formatOvers(t.legalBalls),
      runRate: rate(t.runs, t.legalBalls),
      target: inn.target,
      extras: { ...t.extras, total: t.extras.wides + t.extras.noBalls + t.extras.byes + t.extras.legByes },
    };
  });

  const pending: PendingAction[] = [];
  if (match.status === 'setup') pending.push(match.toss.wonBy ? 'toss_decision' : 'toss');
  if (match.status === 'toss_done') pending.push('start_match');
  if (match.status === 'innings_break') pending.push('start_innings');

  let live: Record<string, unknown> | null = null;
  const inn = match.currentInnings ? match.innings[match.currentInnings - 1] : undefined;
  if (inn && (match.status === 'live' || match.status === 'innings_break' || match.status === 'completed')) {
    const balls = ballsOf(inn.no);
    const t = summarize(balls);
    const lastBall = balls[balls.length - 1];
    const overIdx = Math.floor(t.legalBalls / 6);
    let thisOver = balls.filter((b) => b.over === overIdx);
    let overCompleted = false;
    if (thisOver.length === 0 && overIdx > 0) {
      thisOver = balls.filter((b) => b.over === overIdx - 1);
      overCompleted = true;
    }

    const ballsLeft = Math.max(0, match.overs * 6 - t.legalBalls);
    const runsNeeded = inn.target !== null ? Math.max(0, inn.target - t.runs) : null;

    let sinceWicket = balls.length;
    for (let i = balls.length - 1; i >= 0; i--) {
      if (balls[i].wicket) {
        sinceWicket = balls.length - 1 - i;
        break;
      }
    }
    const partnershipBalls = balls.slice(balls.length - sinceWicket);

    if (match.status === 'live') {
      if (!inn.striker || !inn.nonStriker) pending.push('new_batsman');
      if (!inn.bowler) pending.push('new_bowler');
    }

    const dismissed = new Set(balls.filter((b) => b.wicket).map((b) => b.wicket!.playerOut));
    const atCrease = new Set([inn.striker, inn.nonStriker].filter(Boolean) as string[]);
    const bowlerBalls = (id: string) => balls.filter((b) => b.bowler === id && b.isLegal).length;
    const maxOvers = match.settings.maxOversPerBowler;

    live = {
      inningsNo: inn.no,
      battingTeamName: match.teams[inn.battingTeam].name,
      bowlingTeamName: match.teams[inn.bowlingTeam].name,
      score: `${t.runs}/${t.wickets}`,
      runs: t.runs,
      wickets: t.wickets,
      overs: formatOvers(t.legalBalls),
      ballsLeft,
      runRate: rate(t.runs, t.legalBalls),
      projected: inn.no === 1 && t.legalBalls > 0 ? Math.round((t.runs * match.overs * 6) / t.legalBalls) : null,
      target: inn.target,
      runsNeeded,
      requiredRate: runsNeeded !== null && ballsLeft > 0 ? rate(runsNeeded, ballsLeft) : null,
      striker: inn.striker ? { ...battingLine(inn.striker, balls, names), onStrike: true } : null,
      nonStriker: inn.nonStriker ? { ...battingLine(inn.nonStriker, balls, names), onStrike: false } : null,
      bowler: inn.bowler ? bowlingLine(inn.bowler, balls, names) : null,
      lastOverBowler: inn.lastOverBowler ? names.get(inn.lastOverBowler) ?? null : null,
      thisOver: thisOver.map((b) => labelBall(b, names)),
      overCompleted,
      lastBall: lastBall ? labelBall(lastBall, names) : null,
      freeHit: match.settings.freeHitOnNoBall && isFreeHit(balls) && inn.status === 'in_progress',
      partnership: {
        runs: partnershipBalls.reduce((s, b) => s + b.totalRuns, 0),
        balls: partnershipBalls.filter((b) => b.extra !== 'wide').length,
      },
      availableBatsmen: match.teams[inn.battingTeam].players.filter((p) => !dismissed.has(p.id) && !atCrease.has(p.id)),
      availableBowlers: match.teams[inn.bowlingTeam].players.filter(
        (p) => p.id !== inn.lastOverBowler && (maxOvers === null || bowlerBalls(p.id) < maxOvers * 6),
      ),
    };
  }

  return {
    id: String(match._id),
    shareId: match.shareId,
    shareUrl: shareUrl ?? null,
    isPublic: match.isPublic,
    title: match.title,
    venue: match.venue,
    status: match.status,
    overs: match.overs,
    settings: match.settings,
    teams: match.teams,
    toss: match.toss,
    battingFirst: match.battingFirst,
    result: match.result,
    currentInnings: match.currentInnings,
    innings: inningsSummary,
    pending,
    live,
    updatedAt: match.updatedAt ?? null,
  };
}

export function buildScorecards(match: IMatch, allBalls: BallLike[]) {
  return match.innings.map((inn) =>
    inningsScorecard(match, inn, allBalls.filter((b) => b.inningsNo === inn.no)),
  );
}
