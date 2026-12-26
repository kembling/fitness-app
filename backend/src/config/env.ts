/**
 * env.ts – reads configuration from the .env file ONCE and exposes it as a
 * typed object. Every other file imports `env` instead of touching
 * process.env directly, so a missing setting fails loudly at start-up.
 */
import 'dotenv/config'; // loads backend/.env into process.env

/** Return an env variable, or the fallback, or crash with a clear message. */
function read(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name} (see backend/.env.example)`);
  }
  return value;
}

export const env = {
  port: Number(read('PORT', '3000')),
  isProduction: read('NODE_ENV', 'development') === 'production',
  db: {
    host: read('DB_HOST', 'localhost'),
    port: Number(read('DB_PORT', '5432')),
    user: read('DB_USER', 'postgres'),
    password: read('DB_PASSWORD'),
    database: read('DB_NAME', 'fitness'),
  },
  jwtSecret: read('JWT_SECRET'),
  /** How long a login lasts before the user must sign in again. */
  sessionDays: 7,
} as const;
