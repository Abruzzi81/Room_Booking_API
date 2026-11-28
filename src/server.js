const config = require('./config');
const { createApp } = require('./app');
const db = require('./db');

const app = createApp();
const server = app.listen(config.PORT, () => {
  console.log(`Server running on port ${config.PORT}`);
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received; graceful shutdown started`);
  server.close(async (err) => {
    if (err) console.error('HTTP server close error:', err);
    try {
      await db.destroy();
      console.log('Database pool closed; shutdown complete');
      process.exit(err ? 1 : 0);
    } catch (dbErr) {
      console.error('Database shutdown error:', dbErr);
      process.exit(1);
    }
  });
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
