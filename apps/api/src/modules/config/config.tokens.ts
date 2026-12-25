import { z } from 'zod';
import { EnvSchema, validateEnv } from './env.schema.js';

export const APP_ENV_TOKEN = Symbol('APP_ENV_TOKEN');

export { EnvSchema, validateEnv, type AppEnv } from './env.schema.js';

export function getEnvValue<K extends keyof z.infer<typeof EnvSchema>>(
  env: ReturnType<typeof validateEnv>,
  key: K,
): ReturnType<typeof validateEnv>[K] {
  return env[key];
}
