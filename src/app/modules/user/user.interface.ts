export interface IUser {
  uid: string;
  email: string | null;
  name: string;
  photoURL: string | null;
  lastLoginAt: Date;
}
