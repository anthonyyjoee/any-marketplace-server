import type { z } from 'zod';

import { ShippingProviderError } from '../shipping.provider';
import { responseSchema } from './rajaongkir.schemas';

export const RAJAONGKIR_BASE_URL = 'https://rajaongkir.komerce.id/api/v1';

/** A slow answer fails the request, so checkout can fall back to flat rates instead of hanging. */
const TIMEOUT_MS = 8_000;

export type RajaOngkirClientConfig = {
  apiKey: string;
  baseUrl?: string;
  /** For tests; defaults to the global fetch. */
  fetch?: typeof fetch;
};

export type RajaOngkirRequest<T extends z.ZodType> = {
  method: 'GET' | 'POST';
  path: string;
  query?: Record<string, string>;
  form?: Record<string, string>;
  data: T;
  /** Whether an error answer means "nothing found", which returns `empty` instead. */
  isEmpty(status: number, message: string): boolean;
  empty: z.output<T>;
};

/** Calls RajaOngkir and validates the answer. No retries: every call counts against the quota. */
export function createRajaOngkirClient(config: RajaOngkirClientConfig) {
  const fetchFn = config.fetch ?? fetch;
  const baseUrl = config.baseUrl ?? RAJAONGKIR_BASE_URL;

  return async function request<T extends z.ZodType>(
    req: RajaOngkirRequest<T>,
  ): Promise<z.output<T>> {
    const url = new URL(`${baseUrl}/${req.path}`);
    for (const [name, value] of Object.entries(req.query ?? {})) url.searchParams.set(name, value);
    let response: Response;
    try {
      response = await fetchFn(url, {
        method: req.method,
        headers: { key: config.apiKey, accept: 'application/json' },
        body: req.form ? new URLSearchParams(req.form) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new ShippingProviderError(`RajaOngkir unreachable: ${(error as Error).name}`);
    }
    const body: unknown = await response.json().catch(() => null);
    const envelope = responseSchema.safeParse(body);
    if (!response.ok) {
      const message = envelope.data?.meta.message ?? 'no message';
      if (req.isEmpty(response.status, message)) return req.empty;
      throw new ShippingProviderError(`RajaOngkir ${response.status}: ${message}`, response.status);
    }
    const data = req.data.safeParse(envelope.data?.data);
    if (!data.success) {
      throw new ShippingProviderError(
        `RajaOngkir ${req.path}: unexpected response`,
        response.status,
      );
    }
    return data.data;
  };
}
