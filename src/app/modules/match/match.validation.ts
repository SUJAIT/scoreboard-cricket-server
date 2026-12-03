import { z } from 'zod';

export const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid id');
const team = z.enum(['A', 'B']);

const teamInput = z
  .object({
    name: z.string().trim().max(60).optional(),
    // null / empty names are allowed: they become "Player 1", "Player 2"... and can be renamed later
    players: z.array(z.string().trim().max(60).nullable()).min(2).max(25).optional(),
  })
  .optional();

const idParams = z.object({ params: z.object({ id: objectId }) });

const create = z.object({
  body: z.object({
    title: z.string().trim().max(120).optional(),
    venue: z.string().trim().max(120).nullish(),
    overs: z.number().int().min(1).max(50),
    /** used when a team has no player list: how many placeholder players to create (default 11) */
    playersPerTeam: z.number().int().min(2).max(25).optional(),
    teamA: teamInput,
    teamB: teamInput,
    settings: z
      .object({
        maxOversPerBowler: z.number().int().min(1).max(50).nullish(),
        freeHitOnNoBall: z.boolean().optional(),
      })
      .optional(),
  }),
});

const update = z.object({
  params: idParams.shape.params,
  body: z
    .object({
      title: z.string().trim().min(1).max(120),
      venue: z.string().trim().max(120).nullable(),
      isPublic: z.boolean(),
      overs: z.number().int().min(1).max(50),
      teamAName: z.string().trim().min(1).max(60),
      teamBName: z.string().trim().min(1).max(60),
      maxOversPerBowler: z.number().int().min(1).max(50).nullable(),
      freeHitOnNoBall: z.boolean(),
    })
    .partial()
    .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
});

const toss = z.object({
  params: idParams.shape.params,
  body: z
    .object({
      mode: z.enum(['app', 'manual']),
      wonBy: team.optional(),
      decision: z.enum(['bat', 'bowl']).optional(),
    })
    .refine((b) => b.mode === 'app' || !!b.wonBy, { message: 'Select the team that won the toss', path: ['wonBy'] }),
});

const tossDecision = z.object({
  params: idParams.shape.params,
  body: z.object({ decision: z.enum(['bat', 'bowl']) }),
});

const openers = z.object({
  striker: z.string().min(1),
  nonStriker: z.string().min(1).optional(),
  bowler: z.string().min(1),
});

const start = z.object({ params: idParams.shape.params, body: openers });

const addPlayer = z.object({
  params: z.object({ id: objectId, team }),
  body: z.object({ name: z.string().trim().max(60).nullish() }),
});

const renamePlayer = z.object({
  params: z.object({ id: objectId, playerId: z.string().min(1) }),
  body: z.object({ name: z.string().trim().min(1).max(60) }),
});

const removePlayer = z.object({
  params: z.object({ id: objectId, playerId: z.string().min(1) }),
});

const list = z.object({
  query: z.object({
    status: z.enum(['active', 'setup', 'toss_done', 'live', 'innings_break', 'completed', 'abandoned']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
});

const abandon = z.object({
  params: idParams.shape.params,
  body: z.object({ reason: z.string().trim().max(120).optional() }),
});

export const MatchValidation = { idParams, create, update, toss, tossDecision, start, addPlayer, renamePlayer, removePlayer, list, abandon };
export type CreateMatchInput = z.infer<typeof create>['body'];
export type UpdateMatchInput = z.infer<typeof update>['body'];
export type TossInput = z.infer<typeof toss>['body'];
export type OpenersInput = z.infer<typeof openers>;
export type ListQuery = z.infer<typeof list>['query'];
