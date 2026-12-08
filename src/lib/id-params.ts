import { z } from 'zod';

/** `:id` route parameter; a malformed id is a 400, not a database error. */
export const idParams = z.object({ id: z.uuid() });
