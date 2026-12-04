# How to add an API endpoint

Example: `GET /api/v1/admin/orders/:id/notes`.

1. **Branch:** `git checkout -b feat/order-notes`.
2. **Schema** in `src/modules/orders/orders.schemas.ts`:
   - params/query/body schemas (zod), and a response schema.
   - Register them with the OpenAPI registry (`registry.registerPath(...)`) with summary, tags and error responses (`errorResponses(...)`), and `security` for signed-in routes. Use the full path, `/api/v1/admin/orders/{id}/notes`: the client's base URL is the API origin.
3. **Repository:** add the Prisma query in `orders.repository.ts`. Only this module's tables.
4. **Service:** add `getOrderNotes(orderId)` in `orders.service.ts`. Throw `AppError('NOT_FOUND', 404, …)` when missing. If it changes price, stock or order status, write an audit log in the same transaction.
5. **Mapper:** convert the DB rows to the response shape (`BigInt` → number, dates → ISO).
6. **Controller:** read `req.params`, call the service, `res.json({ data })`.
7. **Route** in `orders.routes.ts`: `router.get('/:id/notes', requireAdmin, validate({ params }), controller.getNotes)`. A new module's router is mounted in `src/api-router.ts`.
8. **Tests:**
   - unit test for the service if it has logic,
   - integration test in `orders.int.test.ts`: 200 for an admin, 403 for a customer, 401 with no token, 400/404 for bad input.
9. **Contract:** `npm run openapi` and commit the updated `openapi.json`.
10. **Check:** `npm run check && npm run test:int`.
11. **PR:** `feat(orders): add order notes endpoint`. After it is deployed, regenerate types in the client (see the client's `docs/how-to/call-the-api.md`).

Checklist for review: correct auth middleware · input validated · error codes from `codes.ts` · no `process.env` · no cross-module repository import · `openapi.json` updated · tests added.
