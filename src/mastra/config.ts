import 'dotenv/config';
import { resolve } from 'node:path';

const baseURL = (process.env.LM_STUDIO_BASE_URL?.trim() || 'http://127.0.0.1:1234/v1').replace(/\/+$/, '');
const parsed = new URL(baseURL);
if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error('LM_STUDIO_BASE_URL must be a plain HTTP(S) endpoint without credentials or query parameters.');
if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) throw new Error('Use HTTPS for a remote model endpoint.');
const boundedInteger = (name: string, fallback: number, min: number, max: number) => {
  const n = process.env[name] ? Number(process.env[name]) : fallback;
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} must be an integer from ${min} to ${max}.`);
  return n;
};
export const config = {
  baseURL, apiKey: process.env.LM_STUDIO_API_KEY?.trim() || 'lm-studio',
  model: process.env.LM_STUDIO_MODEL?.trim() || '',
  timeoutMs: boundedInteger('LM_STUDIO_TIMEOUT_MS', 1_200_000, 1000, 3_600_000),
  maxTokens: boundedInteger('LM_STUDIO_MAX_TOKENS', 7000, 2000, 16000),
  port: boundedInteger('SE_PROJECT_PORT', 4120, 1, 65535),
  dataDir: resolve(process.env.SE_PROJECT_ECOMMERCE_DATA_DIR || '.runtime/ecommerce'),
};
