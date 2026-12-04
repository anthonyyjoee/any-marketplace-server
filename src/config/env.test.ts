import { describe, expect, it } from 'vitest';

import { parseEnv } from './env';

const validSource = { CORS_ORIGINS: 'http://localhost:3000' };

describe('parseEnv', () => {
  it('applies defaults when optional variables are missing', () => {
    const env = parseEnv(validSource);

    expect(env).toMatchObject({ NODE_ENV: 'development', PORT: 4000, LOG_LEVEL: 'info' });
  });

  it('splits CORS_ORIGINS into a list of origins', () => {
    const env = parseEnv({ CORS_ORIGINS: 'https://a.example, https://b.example' });

    expect(env.CORS_ORIGINS).toEqual(['https://a.example', 'https://b.example']);
  });

  it('throws one error naming every invalid variable', () => {
    const source = { PORT: 'not-a-number', CORS_ORIGINS: 'not a url' };

    expect(() => parseEnv(source)).toThrow(/PORT[\s\S]*CORS_ORIGINS/);
  });
});
