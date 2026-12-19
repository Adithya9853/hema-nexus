import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const sqlHost = process.env.SQL_HOST;
const sqlDbName = process.env.SQL_DB_NAME;
const user = process.env.SQL_ADMIN_USER || process.env.SQL_USER;
const password = process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD;
const configuredPort = process.env.SQL_PORT?.trim();
const sqlPort = configuredPort ? Number(configuredPort) : undefined;
const sslSetting = process.env.SQL_SSL?.trim().toLowerCase();
const useSsl = sslSetting === 'true' || (!sslSetting && Boolean(process.env.VERCEL));
const sslCa = process.env.SQL_SSL_CA?.replace(/\\n/g, '\n');

if (!sqlHost) {
  throw new Error('SQL_HOST must be set in environment variables.');
}
if (!sqlDbName) {
  throw new Error('SQL_DB_NAME must be set in environment variables.');
}
if (!user) {
  throw new Error('SQL_ADMIN_USER must be set in environment variables.');
}
if (!password) {
  throw new Error('SQL_ADMIN_PASSWORD must be set in environment variables.');
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: sqlHost,
    user,
    password,
    database: sqlDbName,
    ...(sqlPort && Number.isInteger(sqlPort) && sqlPort > 0 && sqlPort <= 65535
      ? { port: sqlPort }
      : {}),
    ssl: useSsl
      ? { rejectUnauthorized: true, ...(sslCa ? { ca: sslCa } : {}) }
      : false,
  },
  verbose: true,
});
