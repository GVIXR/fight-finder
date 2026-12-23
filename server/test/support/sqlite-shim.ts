// Vitest shim: re-export the node:sqlite builtin through createRequire so the
// test runner doesn't try to resolve "node:sqlite" as an external package.
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';

const require = createRequire(import.meta.url);
const builtin = require('node:sqlite') as { DatabaseSync: DatabaseSyncType };

export const { DatabaseSync } = builtin;