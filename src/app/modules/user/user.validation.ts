import { z } from 'zod';

const updateMe = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(80).optional(),
  }),
});

export const UserValidation = { updateMe };
