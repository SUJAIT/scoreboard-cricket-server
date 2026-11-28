import { Response } from 'express';

/**
 * Keeps the open Server-Sent-Events connections of people watching a match.
 * Every scoring action publishes the fresh snapshot, so every phone updates instantly.
 * (In-memory: run ONE server instance, or put Redis pub/sub here when you scale out.)
 */
class LiveHub {
  private rooms = new Map<string, Set<Response>>();
  private heartbeat: ReturnType<typeof setInterval> | null = null;

  subscribe(shareId: string, res: Response) {
    const room = this.rooms.get(shareId) ?? new Set<Response>();
    room.add(res);
    this.rooms.set(shareId, room);
    if (!this.heartbeat) {
      // comment line every 25s keeps proxies / mobile networks from closing the stream
      this.heartbeat = setInterval(() => {
        this.rooms.forEach((set) => set.forEach((r) => r.write(': ping\n\n')));
      }, 25_000);
      this.heartbeat.unref();
    }
  }

  unsubscribe(shareId: string, res: Response) {
    const room = this.rooms.get(shareId);
    if (!room) return;
    room.delete(res);
    if (room.size === 0) this.rooms.delete(shareId);
    if (this.rooms.size === 0 && this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
  }

  viewers(shareId: string): number {
    return this.rooms.get(shareId)?.size ?? 0;
  }

  publish(shareId: string, data: unknown) {
    const room = this.rooms.get(shareId);
    if (!room || room.size === 0) return;
    const payload = `event: snapshot\ndata: ${JSON.stringify(data)}\n\n`;
    room.forEach((res) => res.write(payload));
  }

  /** Disconnect everyone (match made private or deleted). */
  closeRoom(shareId: string) {
    this.rooms.get(shareId)?.forEach((res) => res.end());
    this.rooms.delete(shareId);
  }

  closeAll() {
    this.rooms.forEach((set) => set.forEach((res) => res.end()));
    this.rooms.clear();
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
  }
}

export const liveHub = new LiveHub();
