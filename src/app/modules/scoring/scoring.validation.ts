import { z } from 'zod';
import { objectId } from '../match/match.validation';

const idParams = z.object({ id: objectId });

const wicket = z.object({
  kind: z.enum(['bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket', 'obstructing_field']),
  /** defaults to the striker; for run outs / obstruction it can be the non-striker */
  playerOut: z.string().min(1).optional(),
  fielder: z.string().trim().max(60).optional(),
});

const ballBody = z.object({
  /** runs run by the batsmen (for a wide: extra runs beyond the 1 penalty run) */
  runs: z.number().int().min(0).max(7).default(0),
  extra: z.enum(['none', 'wide', 'noball', 'bye', 'legbye']).default('none'),
  /** send false when 4 / 6 were run, not hit to the boundary */
  boundary: z.boolean().optional(),
  wicket: wicket.nullish(),
  /** random id made by the app for every tap: a retried request is never counted twice */
  clientId: z.string().min(8).max(64).optional(),
});

const addBall = z.object({ params: idParams, body: ballBody });
const matchOnly = z.object({ params: idParams });
const player = z.object({
  params: idParams,
  body: z.object({
    playerId: z.string().min(1),
    /** replace the bowler in the middle of an over (injury) */
    midOver: z.boolean().optional(),
  }),
});
const replaceBatsman = z.object({
  params: idParams,
  body: z.object({
    /** the batsman at the crease who leaves (wrong player picked, or retired hurt) */
    outPlayerId: z.string().min(1),
    /** the batsman who takes the same place */
    inPlayerId: z.string().min(1),
  }),
});
const ballsQuery = z.object({
  params: idParams,
  query: z.object({ innings: z.coerce.number().int().min(1).max(2).optional() }),
});

export const ScoringValidation = { addBall, matchOnly, player, replaceBatsman, ballsQuery };
export type AddBallInput = z.infer<typeof addBall>['body'];
