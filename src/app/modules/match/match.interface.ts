export type TeamKey = 'A' | 'B';
export type MatchStatus = 'setup' | 'toss_done' | 'live' | 'innings_break' | 'completed' | 'abandoned';
export type InningsEndReason = 'all_out' | 'overs_complete' | 'target_reached' | 'declared';

export interface IPlayer {
  id: string;
  name: string;
}

export interface ITeam {
  name: string;
  players: IPlayer[];
}

export interface IExtras {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
}

export interface IInnings {
  no: 1 | 2;
  battingTeam: TeamKey;
  bowlingTeam: TeamKey;
  status: 'in_progress' | 'completed';
  striker: string | null;
  nonStriker: string | null;
  bowler: string | null;
  lastOverBowler: string | null;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: IExtras;
  target: number | null;
  endReason: InningsEndReason | null;
}

export interface IToss {
  mode: 'app' | 'manual' | null;
  coin: 'heads' | 'tails' | null;
  wonBy: TeamKey | null;
  decision: 'bat' | 'bowl' | null;
}

export interface IResult {
  winner: TeamKey | 'tie' | 'none' | null;
  text: string | null;
}

export interface IMatch {
  _id?: unknown;
  owner: string;
  title: string;
  venue: string | null;
  shareId: string;
  isPublic: boolean;
  overs: number;
  settings: {
    maxOversPerBowler: number | null;
    freeHitOnNoBall: boolean;
  };
  teams: { A: ITeam; B: ITeam };
  toss: IToss;
  battingFirst: TeamKey | null;
  status: MatchStatus;
  currentInnings: 0 | 1 | 2;
  innings: IInnings[];
  result: IResult;
  createdAt?: Date;
  updatedAt?: Date;
}
