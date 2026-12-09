import { describe, expect, it } from 'vitest';

import { parseEnv } from './env';

const DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const validSource = {
  CORS_ORIGINS: 'http://localhost:3000',
  DATABASE_URL,
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  STORAGE_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
  STORAGE_ACCESS_KEY_ID: 'key',
  STORAGE_SECRET_ACCESS_KEY: 'secret',
  STORAGE_PUBLIC_URL: 'https://images.example.com/',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
};

describe('parseEnv', () => {
  it('applies defaults when optional variables are missing', () => {
    const env = parseEnv(validSource);

    expect(env).toMatchObject({ NODE_ENV: 'development', PORT: 4000, LOG_LEVEL: 'info' });
  });

  it('defaults the storage region and buckets and trims the public URL', () => {
    const env = parseEnv(validSource);

    expect(env).toMatchObject({
      STORAGE_REGION: 'auto',
      STORAGE_PUBLIC_BUCKET: 'images',
      STORAGE_PRIVATE_BUCKET: 'digital-files',
      STORAGE_PUBLIC_URL: 'https://images.example.com',
    });
  });

  it('refuses an encryption key that is not 32 bytes', () => {
    const short = Buffer.alloc(16, 7).toString('base64');

    expect(() => parseEnv({ ...validSource, ENCRYPTION_KEY: short })).toThrow('ENCRYPTION_KEY');
  });

  it('takes the store revalidation URL and secret together, or neither', () => {
    const store = {
      STORE_REVALIDATE_URL: 'https://store.example.com/api/revalidate',
      REVALIDATE_SECRET: 's'.repeat(32),
    };

    expect(parseEnv({ ...validSource, ...store })).toMatchObject(store);
    expect(
      parseEnv({ ...validSource, STORE_REVALIDATE_URL: '', REVALIDATE_SECRET: '' }),
    ).toMatchObject({ STORE_REVALIDATE_URL: undefined, REVALIDATE_SECRET: undefined });
    expect(() =>
      parseEnv({ ...validSource, STORE_REVALIDATE_URL: store.STORE_REVALIDATE_URL }),
    ).toThrow('Set both STORE_REVALIDATE_URL and REVALIDATE_SECRET');
    expect(() => parseEnv({ ...validSource, ...store, REVALIDATE_SECRET: 'short' })).toThrow(
      'REVALIDATE_SECRET',
    );
  });

  it('uses fake outside services unless a real provider is chosen', () => {
    expect(parseEnv(validSource)).toMatchObject({
      PAYMENT_PROVIDER: 'fake',
      SHIPPING_PROVIDER: 'fake',
      EMAIL_PROVIDER: 'fake',
    });
  });

  it('requires the keys of each real provider', () => {
    const real = {
      PAYMENT_PROVIDER: 'xendit',
      SHIPPING_PROVIDER: 'rajaongkir',
      EMAIL_PROVIDER: 'resend',
    };
    const keys = {
      XENDIT_SECRET_KEY: 'xnd_development_test',
      XENDIT_CALLBACK_TOKEN: 'token',
      RAJAONGKIR_API_KEY: 'key',
      RESEND_API_KEY: 're_test',
      EMAIL_FROM: 'Toko <orders@toko.example>',
    };

    expect(parseEnv({ ...validSource, ...real, ...keys })).toMatchObject({ ...real, ...keys });
    expect(() => parseEnv({ ...validSource, ...real, XENDIT_SECRET_KEY: '' })).toThrow(
      /XENDIT_SECRET_KEY: Required when PAYMENT_PROVIDER=xendit[\s\S]*XENDIT_CALLBACK_TOKEN[\s\S]*RAJAONGKIR_API_KEY[\s\S]*RESEND_API_KEY[\s\S]*EMAIL_FROM/,
    );
    expect(() => parseEnv({ ...validSource, XENDIT_SECRET_KEY: 'sk_live_wrong' })).toThrow(
      'XENDIT_SECRET_KEY',
    );
  });

  it('splits CORS_ORIGINS into a list of origins', () => {
    const env = parseEnv({ ...validSource, CORS_ORIGINS: 'https://a.example, https://b.example' });

    expect(env.CORS_ORIGINS).toEqual(['https://a.example', 'https://b.example']);
  });

  it('takes the store address from CORS_ORIGINS unless STORE_URL is set', () => {
    const origins = { CORS_ORIGINS: 'https://toko.example,https://www.toko.example' };

    expect(parseEnv({ ...validSource, ...origins }).STORE_URL).toBe('https://toko.example');
    expect(
      parseEnv({ ...validSource, ...origins, STORE_URL: 'https://www.toko.example/' }).STORE_URL,
    ).toBe('https://www.toko.example');
  });

  it('takes the API address from API_URL, else from Render, else localhost', () => {
    const render = { RENDER_EXTERNAL_URL: 'https://api.onrender.com/' };

    expect(parseEnv({ ...validSource, PORT: '4100' }).API_URL).toBe('http://localhost:4100');
    expect(parseEnv({ ...validSource, ...render }).API_URL).toBe('https://api.onrender.com');
    expect(
      parseEnv({ ...validSource, ...render, API_URL: 'https://api.toko.example/' }).API_URL,
    ).toBe('https://api.toko.example');
  });

  it.each(['Toko <orders@toko.example>', 'orders@toko.example'])(
    'accepts EMAIL_FROM %j',
    (from) => {
      expect(parseEnv({ ...validSource, EMAIL_FROM: from }).EMAIL_FROM).toBe(from);
    },
  );

  it.each(['Toko', 'Toko <orders>', 'Toko <orders@toko.example'])(
    'refuses EMAIL_FROM %j',
    (from) => {
      expect(() => parseEnv({ ...validSource, EMAIL_FROM: from })).toThrow('EMAIL_FROM');
    },
  );

  it('throws one error naming every invalid variable', () => {
    const source = { PORT: 'not-a-number', CORS_ORIGINS: 'not a url' };

    expect(() => parseEnv(source)).toThrow(/PORT[\s\S]*CORS_ORIGINS/);
  });

  it('accepts only a Postgres DATABASE_URL', () => {
    expect(() => parseEnv({ ...validSource, DATABASE_URL: 'mysql://root@localhost/db' })).toThrow(
      /DATABASE_URL/,
    );
  });
});
