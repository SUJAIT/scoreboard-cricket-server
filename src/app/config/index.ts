import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(process.cwd(), '.env') });

const must = (key: string): string => {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
};

export default {
  node_env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  database_url: must('DATABASE_URL'),
  cors_origins: (process.env.CORS_ORIGINS || '*')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  public_app_url: (process.env.PUBLIC_APP_URL || '').replace(/\/$/, ''),
  firebase: {
    project_id: must('FIREBASE_PROJECT_ID'),
    client_email: must('FIREBASE_CLIENT_EMAIL'),
    private_key: must('FIREBASE_PRIVATE_KEY').replace(/\\n/g, '\n'),
  },
};
