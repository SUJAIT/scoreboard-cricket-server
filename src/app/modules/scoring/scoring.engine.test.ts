import { describe, it, expect } from 'vitest';
import {
  BallLike,
  checkInningsEnd,
  computeResult,
  Crease,
  DeliveryInput,
  isFreeHit,
  nextCrease,
  resolveDelivery,
  summarize,
} from './scoring.engine';
import { buildScorecards, buildSnapshot } from './scorecard';
import type { IMatch } from '../match/match.interface';

const mkTeam = (name: string, prefix: string, n: number) => ({
  name,
  players: Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i + 1}`, name: `${name} P${i + 1}` })),
});

const mkMatch = (overs = 2): IMatch => ({
  _id: 'm1',
  owner: 'u1',
  title: 'Test',
  venue: null,
  shareId: 'abc',
  isPublic: true,
  overs,
  settings: { maxOversPerBowler: null, freeHitOnNoBall: true },
  teams: { A: mkTeam('Fajr', 'a', 4), B: mkTeam('United', 'b', 4) },
  toss: { mode: 'manual', coin: null, wonBy: 'A', decision: 'bat' },
  battingFirst: 'A',
  status: 'live',
  currentInnings: 1,
  innings: [
    {
      no: 1, battingTeam: 'A', bowlingTeam: 'B', status: 'in_progress',
      striker: 'a1', nonStriker: 'a2', bowler: 'b1', lastOverBowler: null,
      runs: 0, wickets: 0, legalBalls: 0, extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
      target: null, endReason: null,
    },
  ],
  result: { winner: null, text: null },
});

/** Tiny simulator that mimics what the scoring service does. */
class Sim {
  crease: Crease = { striker: 'a1', nonStriker: 'a2', bowler: 'b1', lastOverBowler: null };
  balls: BallLike[] = [];
  play(input: Partial<DeliveryInput> & { runs?: number }) {
    const legalBefore = this.balls.filter((b) => b.isLegal).length;
    const d = resolveDelivery({ runs: 0, extra: 'none', ...input }, this.crease, isFreeHit(this.balls));
    this.balls.push({
      inningsNo: 1, seq: this.balls.length + 1, over: Math.floor(legalBefore / 6),
      striker: this.crease.striker!, nonStriker: this.crease.nonStriker!, bowler: this.crease.bowler!,
      ...d,
    });
    this.crease = nextCrease(this.crease, d, legalBefore);
    return this;
  }
  get totals() { return summarize(this.balls); }
}

describe('strike rotation', () => {
  it('swaps on odd runs only', () => {
    const s = new Sim().play({ runs: 1 });
    expect(s.crease.striker).toBe('a2');
    s.play({ runs: 2 });
    expect(s.crease.striker).toBe('a2');
    s.play({ runs: 4 });
    expect(s.crease.striker).toBe('a2');
  });

  it('swaps ends and clears the bowler at over end', () => {
    const s = new Sim();
    for (let i = 0; i < 6; i++) s.play({ runs: 0 });
    expect(s.crease.striker).toBe('a2');
    expect(s.crease.nonStriker).toBe('a1');
    expect(s.crease.bowler).toBeNull();
    expect(s.crease.lastOverBowler).toBe('b1');
  });

  it('odd run on the last ball keeps the same batsman on strike for the next over', () => {
    const s = new Sim();
    for (let i = 0; i < 5; i++) s.play({ runs: 0 });
    s.play({ runs: 1 });
    expect(s.crease.striker).toBe('a1');
  });
});

describe('extras', () => {
  it('wide is not a legal ball and costs 1 + runs run', () => {
    const s = new Sim().play({ extra: 'wide', runs: 2 });
    expect(s.totals.runs).toBe(3);
    expect(s.totals.legalBalls).toBe(0);
    expect(s.totals.extras.wides).toBe(3);
    expect(s.balls[0].runsOffBat).toBe(0);
    expect(s.crease.striker).toBe('a1');
  });

  it('no ball: penalty + bat runs, not legal', () => {
    const s = new Sim().play({ extra: 'noball', runs: 4 });
    expect(s.totals.runs).toBe(5);
    expect(s.totals.extras.noBalls).toBe(1);
    expect(s.balls[0].runsOffBat).toBe(4);
    expect(s.balls[0].isBoundary).toBe(true);
    expect(s.totals.legalBalls).toBe(0);
  });

  it('byes and leg byes are legal, go to extras and not to the batsman', () => {
    const s = new Sim().play({ extra: 'bye', runs: 1 }).play({ extra: 'legbye', runs: 2 });
    expect(s.totals.runs).toBe(3);
    expect(s.totals.extras.byes).toBe(1);
    expect(s.totals.extras.legByes).toBe(2);
    expect(s.totals.legalBalls).toBe(2);
    expect(s.balls[0].runsOffBat).toBe(0);
  });

  it('a wide does not count as the sixth ball of the over', () => {
    const s = new Sim();
    for (let i = 0; i < 5; i++) s.play({});
    s.play({ extra: 'wide' });
    expect(s.crease.bowler).toBe('b1');
    s.play({});
    expect(s.crease.bowler).toBeNull();
  });
});

describe('wickets', () => {
  it('striker out leaves an empty striker slot', () => {
    const s = new Sim().play({ wicket: { kind: 'bowled' } });
    expect(s.crease.striker).toBeNull();
    expect(s.crease.nonStriker).toBe('a2');
    expect(s.totals.wickets).toBe(1);
  });

  it('caught on the last ball puts the new batsman at the non-striker end', () => {
    const s = new Sim();
    for (let i = 0; i < 5; i++) s.play({});
    s.play({ wicket: { kind: 'caught', fielder: 'Rafi' } });
    expect(s.crease.striker).toBe('a2');
    expect(s.crease.nonStriker).toBeNull();
  });

  it('only a run out can dismiss the non-striker', () => {
    expect(() => new Sim().play({ wicket: { kind: 'bowled', playerOut: 'a2' } })).toThrow();
    // no run completed: the non-striker is run out at his own end
    const s = new Sim().play({ runs: 0, wicket: { kind: 'run_out', playerOut: 'a2' } });
    expect(s.totals.wickets).toBe(1);
    expect(s.crease.nonStriker).toBeNull();
    expect(s.crease.striker).toBe('a1');
    // one run completed: the batsmen crossed, so a2 is now at the striker's end
    const s2 = new Sim().play({ runs: 1, wicket: { kind: 'run_out', playerOut: 'a2' } });
    expect(s2.crease.striker).toBeNull();
    expect(s2.crease.nonStriker).toBe('a1');
  });

  it('rejects bowled on a wide and any non run-out on a free hit', () => {
    expect(() => new Sim().play({ extra: 'wide', wicket: { kind: 'bowled' } })).toThrow();
    expect(() => new Sim().play({ extra: 'noball' }).play({ wicket: { kind: 'bowled' } })).toThrow();
    expect(new Sim().play({ extra: 'noball' }).play({ wicket: { kind: 'run_out' } }).totals.wickets).toBe(1);
    expect(new Sim().play({ extra: 'wide', wicket: { kind: 'stumped' } }).totals.wickets).toBe(1);
  });

  it('a wide on a free hit keeps the free hit; a fair ball uses it up', () => {
    const s = new Sim().play({ extra: 'noball' }).play({ extra: 'wide' });
    expect(isFreeHit(s.balls)).toBe(true);
    expect(() => s.play({ wicket: { kind: 'bowled' } })).toThrow();
    s.play({ runs: 1 });
    expect(isFreeHit(s.balls)).toBe(false);
    expect(isFreeHit(new Sim().play({ extra: 'wide' }).balls)).toBe(false);
  });

  it('asks for a batsman / bowler when missing', () => {
    const s = new Sim().play({ wicket: { kind: 'lbw' } });
    expect(() => s.play({})).toThrow();
  });
});

describe('innings end & result', () => {
  it('ends when all out, overs complete, or target reached', () => {
    const t = { runs: 0, wickets: 3, legalBalls: 5, extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 } };
    expect(checkInningsEnd({ totals: t, overs: 2, battingPlayers: 4, inningsNo: 1, target: null })).toBe('all_out');
    expect(checkInningsEnd({ totals: { ...t, wickets: 1, legalBalls: 12 }, overs: 2, battingPlayers: 4, inningsNo: 1, target: null })).toBe('overs_complete');
    expect(checkInningsEnd({ totals: { ...t, wickets: 1, runs: 20 }, overs: 2, battingPlayers: 4, inningsNo: 2, target: 20 })).toBe('target_reached');
    expect(checkInningsEnd({ totals: { ...t, wickets: 1 }, overs: 2, battingPlayers: 4, inningsNo: 1, target: null })).toBeNull();
  });

  it('writes the result text', () => {
    const base = { overs: 2, firstTeam: 'A' as const, first: { battingTeamName: 'Fajr', runs: 30 } };
    const win2 = computeResult({ ...base, second: { battingTeamName: 'United', battingTeam: 'B', runs: 31, wickets: 1, legalBalls: 9, battingPlayers: 4, target: 31 } });
    expect(win2).toEqual({ winner: 'B', text: 'United won by 2 wickets (3 balls left)' });
    const win1 = computeResult({ ...base, second: { battingTeamName: 'United', battingTeam: 'B', runs: 25, wickets: 3, legalBalls: 12, battingPlayers: 4, target: 31 } });
    expect(win1).toEqual({ winner: 'A', text: 'Fajr won by 5 runs' });
    const tie = computeResult({ ...base, second: { battingTeamName: 'United', battingTeam: 'B', runs: 30, wickets: 3, legalBalls: 12, battingPlayers: 4, target: 31 } });
    expect(tie.winner).toBe('tie');
  });
});

describe('scorecard & snapshot', () => {
  const build = () => {
    const s = new Sim();
    s.play({ runs: 4 }).play({ runs: 1 }).play({ extra: 'wide' }).play({ runs: 0 }).play({ runs: 0 }).play({ runs: 6 }).play({ runs: 0 });
    // over 1 done (a1 now on strike); new bowler b2
    s.crease.bowler = 'b2';
    s.play({ runs: 0 }).play({ wicket: { kind: 'caught', fielder: 'Sam' } });
    return s;
  };

  it('batting line counts balls faced, fours, sixes and how out', () => {
    const s = build();
    const m = mkMatch();
    const [card] = buildScorecards(m, s.balls);
    const a1 = card.batting.find((b) => b.playerId === 'a1')!;
    const a2 = card.batting.find((b) => b.playerId === 'a2')!;
    expect(a1.runs).toBe(5);
    expect(a1.balls).toBe(4);
    expect(a1.fours).toBe(1);
    expect(a1.isOut).toBe(true);
    expect(a1.howOut).toBe('c Sam b United P2');
    expect(a2.sixes).toBe(1);
    expect(a2.runs).toBe(6);
    expect(a2.balls).toBe(4); // the wide is not a ball faced
    expect(a2.isOut).toBe(false);
    expect(card.fallOfWickets[0].runs).toBe(12);
  });

  it('bowling line: wides are charged, maiden needs a clean over', () => {
    const s = new Sim();
    for (let i = 0; i < 6; i++) s.play({});
    const [card] = buildScorecards(mkMatch(), s.balls);
    expect(card.bowling[0].maidens).toBe(1);
    expect(card.bowling[0].overs).toBe('1.0');
    const s2 = new Sim().play({ extra: 'wide' });
    for (let i = 0; i < 6; i++) s2.play({});
    const [card2] = buildScorecards(mkMatch(), s2.balls);
    expect(card2.bowling[0].maidens).toBe(0);
    expect(card2.bowling[0].runs).toBe(1);
    expect(card2.bowling[0].wides).toBe(1);
  });

  it('snapshot reports what the UI must ask next', () => {
    const s = new Sim();
    for (let i = 0; i < 6; i++) s.play({});
    const m = mkMatch();
    Object.assign(m.innings[0], { ...s.crease, legalBalls: 6 });
    let snap = buildSnapshot(m, s.balls);
    expect(snap.pending).toEqual(['new_bowler']);
    const live = snap.live as { thisOver: unknown[]; overCompleted: boolean; availableBowlers: { id: string }[] };
    expect(live.overCompleted).toBe(true);
    expect(live.thisOver).toHaveLength(6);
    expect(live.availableBowlers.map((p) => p.id)).toEqual(['b2', 'b3', 'b4']);

    m.status = 'setup';
    m.innings = [];
    m.currentInnings = 0;
    snap = buildSnapshot(m, []);
    expect(snap.pending).toEqual(['toss_decision']);
  });

  it('shows the free hit flag after a no ball', () => {
    const s = new Sim().play({ extra: 'noball' });
    const m = mkMatch();
    const snap = buildSnapshot(m, s.balls);
    expect((snap.live as { freeHit: boolean }).freeHit).toBe(true);
  });
});
