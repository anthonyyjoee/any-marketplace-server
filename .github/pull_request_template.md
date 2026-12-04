## What and why

<!-- One or two sentences. Link the PRD requirement (e.g. CHK-4) or issue. -->

## Checklist

- [ ] `npm run check` and `npm run test:int` pass
- [ ] New endpoints validate input with zod and use the right auth middleware
- [ ] Error codes come from `src/lib/errors/codes.ts`
- [ ] Price, stock and order-status changes write an audit log
- [ ] `openapi.json` regenerated (if the API changed) and the change is backward-compatible
- [ ] Migration SQL reviewed; new tables have RLS enabled
- [ ] No secrets, tokens or personal data in code or logs
