# Elite Edition ERP — Backend Architecture (`EliteEditionMongo`)

This document outlines the backend API structure, configuration validation, error handling contract, service/controller separation, and caching conventions for `EliteEditionMongo` (v2.8.0).

---

## 1. Folder Structure

| Directory | Responsibility | Naming Convention |
| --- | --- | --- |
| `src/config/` | Joi-validated env schema (`config.js`), side-effect-free env helpers (`appEnv.js`), CORS, CSP, logger, R2/S3, Firebase. | `camelCase.js` / `cors.config.ts` |
| `src/routes/v1/` | Express v1 route definitions mounted under `/v1/*` (`routes/v1/index.js`). | `<domain>.route.js` |
| `src/middlewares/` | Auth (`auth.middleware.js`), FLAC/tenancy guards, rate limiters, centralized Express error converter/handler (`error.js`). | `<name>.middleware.js` / `error.js` |
| `src/validations/` | Joi request payload & query validation schemas. | `<domain>.validation.js` |
| `src/controllers/` | Thin HTTP transport adapters that parse validated inputs, invoke services, and forward errors via `sendError()`. | `<domain>.controller.js` |
| `src/services/` | Domain business rules, transactions, cache invalidation, PDF/QR engines, and integrations (`printConfig.service.js`, `salesList.service.js`, `webPush.service.js`, etc.). | `<domain>.service.js` |
| `src/db/models/` | Mongoose schemas & indexes (`db/models/index.js`). | `<entity>.model.js` |
| `src/utils/` | Shared helpers: `ApiError.js`, `catchAsync.js`, `errorResponder.js`, `ttlCache.js`, `imageUrlHelper.js`. | `camelCase.js` |
| `src/schedule/` & `src/sockets/` | Automated cron bots/reports and Socket.IO room/event managers. | `camelCase.js` |
| `src/tests/` | Fast Node `--test` offline unit specs + Supertest security/integration suites. | `*.test.js` |

---

## 2. Environment Convention & Validation

All environment variables use `SCREAMING_SNAKE_CASE`. See [`.env.example`](.env.example).

- **Strict Boot Validation ([`src/config/config.js`](src/config/config.js)):** Validates required runtime configuration via `@hapi/joi`, including `APP_DOMAIN`, `APP_URL`, `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `LEGACY_SERVER_IPS`, `COOKIE_DOMAIN`, Mongo/Redis URIs, and object storage credentials.
- **Side-Effect-Free Access ([`src/config/appEnv.js`](src/config/appEnv.js)):** Exposes pure helpers (`appEnv.publicAppUrl`, `appEnv.corsAllowedOrigins`, `appEnv.isLegacyIpHost()`, `appEnv.normalizeLegacyIpUrls()`) usable in unit tests and helpers without forcing full Express/DB initialization.

---

## 3. Unified Error Handling Contract

Both Express error middleware ([`src/middlewares/error.js`](src/middlewares/error.js)) and inline controller error responses ([`src/utils/errorResponder.js`](src/utils/errorResponder.js)) share the same normalization pipeline (`normalizeControllerError` + `sendError`), emitting:

```json
{
  "success": false,
  "code": "BAD_REQUEST | VALIDATION_FAILED | INVALID_ID | DUPLICATE | UNAUTHORIZED | FORBIDDEN | NOT_FOUND | CONFLICT | INTERNAL_ERROR",
  "error": "Human-readable sanitized message",
  "message": "Human-readable sanitized message",
  "fields": { "optionalField": "Field error message" },
  "requestId": "req-correlation-id"
}
```

- Controllers throw `new ApiError(httpStatus.*, message)` from services and catch with `sendError(req, res, err, { context, fallbackMessage })`.
- Mongoose `ValidationError`, `CastError`, and Mongo `11000` duplicate-key errors are automatically translated into structured `400` / `409` payloads without leaking internal stack traces or DB internals in production.

---

## 4. Service Layer & In-Memory Caching Pattern

- **Thin Controller Pattern:** Example reference implementation is [`src/controllers/printConfig.controller.js`](src/controllers/printConfig.controller.js) delegating defaults, mutation validation (`VALID_CONFIG_FIELDS`, `applyConfigMutation`, `applyCompanySettings`), operator enrichment, and maintenance lock state to [`src/services/printConfig.service.js`](src/services/printConfig.service.js).
- **Bounded TTL Caching ([`src/utils/ttlCache.js`](src/utils/ttlCache.js)):** Services wrap high-frequency read endpoints (`printConfig`, `design`, `designerTask`, `billing`, `inventory`, `changeApproval`, `fabric`, `fabricChallan`, `salesList.service.js`) in bounded LRU `TtlCache` instances with in-flight request coalescing and explicit mutation invalidation (`cache.clear()` / `cache.invalidatePrefix()`).

---

## 5. Verification Commands

```bash
# Fast offline unit tests (env helpers, TtlCache, errorResponder, printConfig.service)
npm run test:unit

# Full security, tenancy, FLAC, QR, EOD, and concurrency suites
npm test
```
