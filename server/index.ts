// Entry point: reads the environment and starts the server. See app.ts for the implementation.
// Node >= 22.18 runs this file directly (type stripping): `node server/index.ts`.
import { configFromEnv, createApp } from './app.ts';

const cfg = configFromEnv(process.env);
const app = createApp(cfg);
app.server.listen(cfg.port, cfg.host, () => {
  console.log(`dl-commander listening on http://${cfg.host}:${cfg.port}, downloads in ${cfg.downloadDir}`);
  if (cfg.authToken) console.log('Sign-in is required (AUTH_TOKEN is set).');
});

app.listener?.listen(cfg.streamPort, cfg.host, () => console.log(`Live stream listeners on port ${cfg.streamPort}`));

const shutdown = () => {
  void app.close().then(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
