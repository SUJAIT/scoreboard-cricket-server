import { Router } from 'express';
import { LiveControllers as C } from './live.controller';

/** Public (no sign in): anyone with the share link can watch. */
const router = Router();

router.get('/matches', C.list);
router.get('/matches/:shareId', C.get);
router.get('/matches/:shareId/stream', C.stream);

export const LiveRoutes = router;
