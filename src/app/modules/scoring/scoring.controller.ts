import { Request } from 'express';
import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { ScoringServices as S } from './scoring.service';

const uid = (req: Request) => req.user!.uid;

const addBall = catchAsync(async (req, res) => {
  sendResponse(res, { statusCode: 201, message: 'Ball added', data: await S.addBall(uid(req), req.params.id, req.body) });
});
const undo = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Last ball removed', data: await S.undoLast(uid(req), req.params.id) });
});
const correct = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Last ball corrected', data: await S.correctLast(uid(req), req.params.id, req.body) });
});
const batsman = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Batsman set', data: await S.setBatsman(uid(req), req.params.id, req.body.playerId) });
});
const replaceBatsman = catchAsync(async (req, res) => {
  sendResponse(res, {
    message: 'Batsman changed',
    data: await S.replaceBatsman(uid(req), req.params.id, req.body.outPlayerId, req.body.inPlayerId),
  });
});
const bowler = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Bowler set', data: await S.setBowler(uid(req), req.params.id, req.body.playerId, req.body.midOver) });
});
const swap = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Strike swapped', data: await S.swapStrike(uid(req), req.params.id) });
});
const endInnings = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Innings ended', data: await S.endInnings(uid(req), req.params.id) });
});
const abandon = catchAsync(async (req, res) => {
  sendResponse(res, { message: 'Match abandoned', data: await S.abandon(uid(req), req.params.id, req.body?.reason) });
});
const balls = catchAsync(async (req, res) => {
  const innings = (req.query as { innings?: number }).innings;
  sendResponse(res, { data: await S.ballLog(uid(req), req.params.id, innings) });
});

export const ScoringControllers = { addBall, undo, correct, batsman, replaceBatsman, bowler, swap, endInnings, abandon, balls };
