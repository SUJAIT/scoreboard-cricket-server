import { Router } from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { UserControllers } from './user.controller';
import { UserValidation } from './user.validation';

const router = Router();

router.post('/sync', auth, UserControllers.sync);
router.get('/me', auth, UserControllers.me);
router.patch('/me', auth, validateRequest(UserValidation.updateMe), UserControllers.updateMe);

export const UserRoutes = router;
