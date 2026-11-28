import { AppError } from '../../errors/AppError';
import type { AuthUser } from '../../../types/express';
import { User } from './user.model';

/** Called by the app right after Firebase sign-in (Google popup or email + password). */
const sync = async (auth: AuthUser) => {
  return User.findOneAndUpdate(
    { uid: auth.uid },
    {
      $set: { email: auth.email ?? null, photoURL: auth.picture ?? null, lastLoginAt: new Date() },
      $setOnInsert: { uid: auth.uid, name: auth.name ?? (auth.email ? auth.email.split('@')[0] : 'Scorer') },
    },
    { upsert: true, new: true },
  );
};

const me = async (uid: string) => {
  const user = await User.findOne({ uid });
  if (!user) throw new AppError(404, 'Profile not found. Call POST /users/sync after sign in');
  return user;
};

const updateMe = async (uid: string, payload: { name?: string }) => {
  const user = await User.findOneAndUpdate({ uid }, { $set: payload }, { new: true });
  if (!user) throw new AppError(404, 'Profile not found');
  return user;
};

export const UserServices = { sync, me, updateMe };
