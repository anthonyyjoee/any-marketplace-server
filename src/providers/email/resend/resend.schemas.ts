import { z } from 'zod';

export const sentSchema = z.object({ id: z.string().min(1) });

export const errorSchema = z.object({ name: z.string(), message: z.string() });
