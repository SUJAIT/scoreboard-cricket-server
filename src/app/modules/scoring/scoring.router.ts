import { Router } from 'express';
import validateRequest from '../../middlewares/validateRequest';
import { MatchValidation } from '../match/match.validation';
import { ScoringControllers as C } from './scoring.controller';
import { ScoringValidation as V } from './scoring.validation';

/** Mounted under /matches behind the auth middleware (see routes/index.ts). */
const router = Router();

router.get('/:id/balls', validateRequest(V.ballsQuery), C.balls);
router.post('/:id/balls', validateRequest(V.addBall), C.addBall);
router.delete('/:id/balls/last', validateRequest(V.matchOnly), C.undo);
router.put('/:id/balls/last', validateRequest(V.addBall), C.correct);

router.post('/:id/batsman', validateRequest(V.player), C.batsman);
router.post('/:id/batsman/replace', validateRequest(V.replaceBatsman), C.replaceBatsman);
router.post('/:id/bowler', validateRequest(V.player), C.bowler);
router.post('/:id/swap-strike', validateRequest(V.matchOnly), C.swap);
router.post('/:id/end-innings', validateRequest(V.matchOnly), C.endInnings);
router.post('/:id/abandon', validateRequest(MatchValidation.abandon), C.abandon);

export const ScoringRoutes = router;
