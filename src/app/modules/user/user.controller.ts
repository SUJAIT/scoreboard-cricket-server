import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { UserServices } from './user.services';

const sync = catchAsync(async (req, res) => {
  const data = await UserServices.sync(req.user!);
  sendResponse(res, { message: 'Signed in', data });
});

const me = catchAsync(async (req, res) => {
  sendResponse(res, { data: await UserServices.me(req.user!.uid) });
});

const updateMe = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Profile updated', data: await UserServices.updateMe(req.user!.uid, req.body) });
});

export const UserControllers = { sync, me, updateMe };
