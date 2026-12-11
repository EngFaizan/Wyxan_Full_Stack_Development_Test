import { createConnection } from 'node:net';

/**
 * API tests run against the same MongoDB 7 the app uses (docker compose), each
 * run in its own throwaway database that the test drops when it finishes.
 * Set MONGO_TEST_URL to point at a different server.
 */
export const TEST_DB_PREFIX = 'smallweb_test_';

export async function testDatabaseUrl(): Promise<string> {
  const url = new URL(process.env.MONGO_TEST_URL ?? 'mongodb://localhost:27017');
  await assertReachable(url.hostname, Number(url.port || 27017));
  url.pathname = `/${TEST_DB_PREFIX}${process.pid}_${Date.now()}`;
  return url.toString();
}

function assertReachable(host: string, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port, timeout: 2000 });
    const fail = () => {
      socket.destroy();
      reject(new Error(`MongoDB is not reachable at ${host}:${port}. Start it with: docker compose up -d`));
    };
    socket.once('connect', () => {
      socket.end();
      resolve();
    });
    socket.once('timeout', fail);
    socket.once('error', fail);
  });
}

/**
 * Waits until every model's indexes exist. Mongoose builds them in the
 * background when the app starts; a test that runs first can miss the unique
 * address index or the text index, and a build still running when the test
 * drops its database recreates a collection after the drop. Call this right
 * after app.init().
 */
export async function indexesReady(db: { models: Record<string, { init(): Promise<unknown> }> }): Promise<void> {
  await Promise.all(Object.values(db.models).map((m) => m.init()));
}
