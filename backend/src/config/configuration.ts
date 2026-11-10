/**
 * Central configuration. Values come from .env (see .env.example).
 * Defaults below follow the official requirements workbook (docs/requirements/SP1_Requirements.xlsx).
 */
export default () => ({
  port: parseInt(process.env.PORT ?? '3000', 10),
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3001',
  mongoUri: process.env.MONGODB_URI,
  isProd: process.env.NODE_ENV === 'production',

  auth: {
    jwtSecret: process.env.JWT_SECRET,
    // short-lived access token; the frontend calls POST /auth/refresh when it gets a 401
    accessTokenMinutes: parseInt(process.env.ACCESS_TOKEN_MINUTES ?? '15', 10),
    // ACC-06: no authenticated request for 30 minutes -> session expires
    idleTimeoutMinutes: parseInt(process.env.IDLE_TIMEOUT_MINUTES ?? '30', 10),
    // ACC-05: 5 failures -> locked 15 minutes
    maxFailedLogins: parseInt(process.env.MAX_FAILED_LOGINS ?? '5', 10),
    lockoutMinutes: parseInt(process.env.LOCKOUT_MINUTES ?? '15', 10),
  },

  admin: {
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  },

  booking: {
    // FLT-22 / HTL-18: 10-minute hold
    holdMinutes: parseInt(process.env.HOLD_MINUTES ?? '10', 10),
    // PAY-04: ONE platform currency for all flight/hotel prices, payments and refunds
    platformCurrency: (process.env.PLATFORM_CURRENCY ?? 'USD').toUpperCase(),
  },

  uploads: {
    dir: process.env.UPLOAD_DIR ?? 'uploads',
    publicUrl: process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? '3000'}`,
  },

  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  },

  fxRates: {
    baseUrl: process.env.FXRATES_BASE_URL ?? 'https://api.fxratesapi.com',
    apiKey: process.env.FXRATES_API_KEY,
  },
});

/** Fails fast on startup if a required variable is missing, instead of crashing later. */
export function validateEnv(env: Record<string, unknown>) {
  const required = ['MONGODB_URI', 'JWT_SECRET'];
  const missing = required.filter((k) => !env[k]);
  if (missing.length) {
    throw new Error(`Missing required env variables: ${missing.join(', ')} (copy .env.example to .env)`);
  }
  if (String(env.JWT_SECRET).length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters');
  }
  return env;
}
