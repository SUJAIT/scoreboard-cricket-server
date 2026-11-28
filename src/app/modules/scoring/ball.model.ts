import { Schema, Types, model } from 'mongoose';
import { BallLike, Crease } from './scoring.engine';

/** One delivery. The ball log is the source of truth; every total is recomputed from it. */
export interface IBall extends BallLike {
  _id?: Types.ObjectId;
  match: Types.ObjectId;
  ballInOver: number;
  before: Crease;
  clientId: string | null;
  createdAt?: Date;
}

const wicketSchema = new Schema(
  {
    kind: { type: String, required: true },
    playerOut: { type: String, required: true },
    fielder: { type: String, default: null },
  },
  { _id: false },
);

const ballSchema = new Schema(
  {
    match: { type: Schema.Types.ObjectId, ref: 'Match', required: true },
    inningsNo: { type: Number, required: true },
    seq: { type: Number, required: true },
    over: { type: Number, required: true },
    ballInOver: { type: Number, required: true },
    striker: { type: String, required: true },
    nonStriker: { type: String, required: true },
    bowler: { type: String, required: true },
    runs: { type: Number, required: true },
    extra: { type: String, enum: ['none', 'wide', 'noball', 'bye', 'legbye'], default: 'none' },
    extraRuns: { type: Number, default: 0 },
    runsOffBat: { type: Number, default: 0 },
    totalRuns: { type: Number, required: true },
    isLegal: { type: Boolean, required: true },
    isBoundary: { type: Boolean, default: false },
    wicket: { type: wicketSchema, default: null },
    // crease before this ball: lets undo restore the exact previous state
    before: {
      striker: { type: String, default: null },
      nonStriker: { type: String, default: null },
      bowler: { type: String, default: null },
      lastOverBowler: { type: String, default: null },
    },
    // optional idempotency key so a retry on bad mobile network never double-counts
    clientId: { type: String, default: null },
  },
  { timestamps: true },
);

ballSchema.index({ match: 1, inningsNo: 1, seq: 1 }, { unique: true });
ballSchema.index(
  { match: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } },
);

export const Ball = model<IBall>('Ball', ballSchema);
