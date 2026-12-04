import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Express } from 'express';

export type ServedApp = { baseUrl: string; close: () => Promise<void> };

/** Starts an app on a free port for tests that call it over HTTP. */
export async function serve(app: Express): Promise<ServedApp> {
  const server: Server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
