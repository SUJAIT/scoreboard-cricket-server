import { firebaseAuth } from '../lib/firebase';
import { AppError } from '../errors/AppError';
import catchAsync from '../utils/catchAsync';

/** Verifies the Firebase ID token sent as `Authorization: Bearer <token>`. */
const auth = catchAsync(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new AppError(401, 'Please sign in first', 'NO_TOKEN');
  }

  let decoded;
  try {
    decoded = await firebaseAuth.verifyIdToken(header.slice(7));
  } catch {
    throw new AppError(401, 'Your session expired. Please sign in again', 'BAD_TOKEN');
  }

  req.user = {
    uid: decoded.uid,
    email: decoded.email,
    name: decoded.name,
    picture: decoded.picture,
  };
  next();
});

export default auth;
