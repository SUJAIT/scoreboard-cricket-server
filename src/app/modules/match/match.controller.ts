import { Request } from 'express';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { MatchServices } from './match.service';
import { ListQuery } from './match.validation';

const uid = (req: Request) => req.user!.uid;

const create = catchAsync(async (req, res) => {
  sendResponse(res, { statusCode: 201, message: 'Match created', data: await MatchServices.createMatch(uid(req), req.body) });
});

const list = catchAsync(async (req, res) => {
  const { items, meta } = await MatchServices.listMatches(uid(req), req.query as unknown as ListQuery);
  sendResponse(res, { data: items, meta });
});

const get = catchAsync(async (req, res) => {
  sendResponse(res, { data: await MatchServices.getMatch(uid(req), req.params.id) });
});

const scorecard = catchAsync(async (req, res) => {
  sendResponse(res, { data: await MatchServices.getScorecard(uid(req), req.params.id) });
});

const update = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Match updated', data: await MatchServices.updateMatch(uid(req), req.params.id, req.body) });
});

const regenerateShare = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'New share link created', data: await MatchServices.regenerateShareLink(uid(req), req.params.id) });
});

const remove = catchAsync(async (req, res) => {
  await MatchServices.deleteMatch(uid(req), req.params.id);
  sendResponse(res, { message: 'Match deleted' });
});

const addPlayer = catchAsync(async (req, res) => {
  const data = await MatchServices.addPlayer(uid(req), req.params.id, req.params.team as 'A' | 'B', req.body.name);
  sendResponse(res, { statusCode: 201, message: 'Player added', data });
});

const renamePlayer = catchAsync(async (req, res) => {
  const data = await MatchServices.renamePlayer(uid(req), req.params.id, req.params.playerId, req.body.name);
  sendResponse(res, { message: 'Player renamed', data });
});

const removePlayer = catchAsync(async (req, res) => {
  const data = await MatchServices.removePlayer(uid(req), req.params.id, req.params.playerId);
  sendResponse(res, { message: 'Player removed', data });
});

const toss = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Toss done', data: await MatchServices.doToss(uid(req), req.params.id, req.body) });
});

const tossDecision = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Toss decision saved', data: await MatchServices.tossDecision(uid(req), req.params.id, req.body.decision) });
});

const start = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Match started', data: await MatchServices.startMatch(uid(req), req.params.id, req.body) });
});

const startNextInnings = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Second innings started', data: await MatchServices.startNextInnings(uid(req), req.params.id, req.body) });
});

export const MatchControllers = {
  create, list, get, scorecard, update, regenerateShare, remove,
  addPlayer, renamePlayer, removePlayer, toss, tossDecision, start, startNextInnings,
};
