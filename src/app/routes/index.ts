import { Router } from 'express';
import auth from '../middlewares/auth';
import { LiveRoutes } from '../modules/live/live.router';
import { MatchRoutes } from '../modules/match/match.router';
import { ScoringRoutes } from '../modules/scoring/scoring.router';
import { UserRoutes } from '../modules/user/user.router';

const router = Router();

// signed-in scorer
const matches = Router();
matches.use(auth); // verified once for both routers below
matches.use(MatchRoutes);
matches.use(ScoringRoutes);

router.use('/users', UserRoutes);
router.use('/matches', matches);

// public live scoreboard (share link)
router.use('/public', LiveRoutes);

export default router;
