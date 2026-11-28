import { Schema, model } from 'mongoose';
import { IMatch } from './match.interface';

const playerSchema = new Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
  },
  { _id: false },
);

const teamSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    players: { type: [playerSchema], default: [] },
  },
  { _id: false },
);

const inningsSchema = new Schema(
  {
    no: { type: Number, enum: [1, 2], required: true },
    battingTeam: { type: String, enum: ['A', 'B'], required: true },
    bowlingTeam: { type: String, enum: ['A', 'B'], required: true },
    status: { type: String, enum: ['in_progress', 'completed'], default: 'in_progress' },
    striker: { type: String, default: null },
    nonStriker: { type: String, default: null },
    bowler: { type: String, default: null },
    lastOverBowler: { type: String, default: null },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    extras: {
      wides: { type: Number, default: 0 },
      noBalls: { type: Number, default: 0 },
      byes: { type: Number, default: 0 },
      legByes: { type: Number, default: 0 },
    },
    target: { type: Number, default: null },
    endReason: { type: String, default: null },
  },
  { _id: false },
);

const matchSchema = new Schema(
  {
    owner: { type: String, required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    venue: { type: String, default: null, trim: true, maxlength: 120 },
    shareId: { type: String, required: true, unique: true },
    isPublic: { type: Boolean, default: true },
    overs: { type: Number, required: true, min: 1, max: 50 },
    settings: {
      maxOversPerBowler: { type: Number, default: null },
      freeHitOnNoBall: { type: Boolean, default: true },
    },
    teams: {
      A: { type: teamSchema, required: true },
      B: { type: teamSchema, required: true },
    },
    toss: {
      mode: { type: String, default: null },
      coin: { type: String, default: null },
      wonBy: { type: String, default: null },
      decision: { type: String, default: null },
    },
    battingFirst: { type: String, default: null },
    status: {
      type: String,
      enum: ['setup', 'toss_done', 'live', 'innings_break', 'completed', 'abandoned'],
      default: 'setup',
    },
    currentInnings: { type: Number, default: 0 },
    innings: { type: [inningsSchema], default: [] },
    result: {
      winner: { type: String, default: null },
      text: { type: String, default: null },
    },
  },
  { timestamps: true },
);

matchSchema.index({ owner: 1, updatedAt: -1 });
matchSchema.index({ isPublic: 1, status: 1, updatedAt: -1 });

export const Match = model<IMatch>('Match', matchSchema);
