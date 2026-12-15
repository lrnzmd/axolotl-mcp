#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { AxolotlApi } from './api.js';
import { readConfig } from './config.js';
import { createServer } from './server.js';

try {
  const api = new AxolotlApi(readConfig(process.env));
  serveStdio(() => createServer(api), { onerror: (error) => console.error(error) });
} catch (error) {
  // Su stderr: stdout è riservato al protocollo
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
