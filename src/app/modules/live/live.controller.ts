import catchAsync from '../../utils/catchAsync';
import sendResponse from '../../utils/sendResponse';
import { getSnapshot } from '../match/match.helpers';
import { liveHub } from './live.hub';
import { LiveServices } from './live.service';

const get = catchAsync(async (req, res) => {
  sendResponse(res, { data: await LiveServices.getByShareId(req.params.shareId) });
});

const list = catchAsync(async (req, res) => {
  const status = req.query.status === 'completed' ? 'completed' : 'live';
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  sendResponse(res, { data: await LiveServices.listPublic(status, limit) });
});

/**
 * Server-Sent Events. The browser side is just:
 *   const es = new EventSource(`${API}/public/matches/${shareId}/stream`);
 *   es.addEventListener('snapshot', (e) => setMatch(JSON.parse(e.data)));
 * EventSource reconnects by itself and receives a fresh snapshot each time.
 */
const stream = catchAsync(async (req, res) => {
  const { shareId } = req.params;
  const match = await LiveServices.findPublic(shareId);

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  res.write(`event: snapshot\ndata: ${JSON.stringify(await getSnapshot(match))}\n\n`);

  liveHub.subscribe(shareId, res);
  req.on('close', () => liveHub.unsubscribe(shareId, res));
});

export const LiveControllers = { get, list, stream };
