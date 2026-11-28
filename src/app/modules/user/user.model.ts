import { Schema, model } from 'mongoose';
import { IUser } from './user.interface';

const userSchema = new Schema<IUser>(
  {
    uid: { type: String, required: true, unique: true },
    email: { type: String, default: null, lowercase: true, trim: true },
    name: { type: String, default: '', trim: true, maxlength: 80 },
    photoURL: { type: String, default: null },
    lastLoginAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

export const User = model<IUser>('User', userSchema);
