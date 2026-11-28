import { Server } from 'http';
import mongoose from 'mongoose';
import app from './app';
import config from './app/config';
import { liveHub } from './app/modules/live/live.hub';

let server: Server;

async function main() {
  await mongoose.connect(config.database_url);
  console.log('MongoDB connected');
  server = app.listen(config.port, () => {
    console.log(`Score Board server is running on port ${config.port}`);
  });
}

const shutdown = (signal: string) => {
  console.log(`${signal} received, shutting down`);
  liveHub.closeAll();
  server?.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
