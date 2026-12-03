import { Router } from 'express';
import validateRequest from '../../middlewares/validateRequest';
import { MatchControllers as C } from './match.controller';
import { MatchValidation as V } from './match.validation';

/** Mounted under /matches behind the auth middleware (see routes/index.ts). */
const router = Router();

router.post('/', validateRequest(V.create), C.create);
router.get('/', validateRequest(V.list), C.list);
router.get('/:id', validateRequest(V.idParams), C.get);
router.get('/:id/scorecard', validateRequest(V.idParams), C.scorecard);
router.patch('/:id', validateRequest(V.update), C.update);
router.delete('/:id', validateRequest(V.idParams), C.remove);
router.post('/:id/share/regenerate', validateRequest(V.idParams), C.regenerateShare);

router.post('/:id/teams/:team/players', validateRequest(V.addPlayer), C.addPlayer);
router.patch('/:id/players/:playerId', validateRequest(V.renamePlayer), C.renamePlayer);
router.delete('/:id/players/:playerId', validateRequest(V.removePlayer), C.removePlayer);

router.post('/:id/toss', validateRequest(V.toss), C.toss);
router.post('/:id/toss/decision', validateRequest(V.tossDecision), C.tossDecision);
router.post('/:id/start', validateRequest(V.start), C.start);
router.post('/:id/innings/next', validateRequest(V.start), C.startNextInnings);

export const MatchRoutes = router;
