import { config } from './config.js';
import { createApp } from './app.js';

const handle = createApp({
  dbPath: config.dbPath,
  jwtSecret: config.jwtSecret,
  accessTtl: config.accessTokenTtl,
  refreshTtlSec: config.refreshTokenTtlSec,
  minAgeYears: config.minAgeYears,
});

handle.app.listen(config.port, () => {
  console.log(`Fight Finder API listening on http://localhost:${config.port}`);
  console.log(`Database: ${config.dbPath}`);
});