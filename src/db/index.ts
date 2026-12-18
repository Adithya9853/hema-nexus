import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const configuredPort = process.env.SQL_PORT?.trim();
    const sqlPort = configuredPort ? Number(configuredPort) : undefined;
    const sslSetting = process.env.SQL_SSL?.trim().toLowerCase();
    const useSsl = sslSetting === 'true' || (!sslSetting && Boolean(process.env.VERCEL));
    const sslCa = process.env.SQL_SSL_CA?.replace(/\\n/g, '\n');

    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      ...(sqlPort && Number.isInteger(sqlPort) && sqlPort > 0 && sqlPort <= 65535
        ? { port: sqlPort }
        : {}),
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      ssl: useSsl
        ? { rejectUnauthorized: true, ...(sslCa ? { ca: sslCa } : {}) }
        : false,
      max: 10,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 30000,
      statement_timeout: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
export { pool };
