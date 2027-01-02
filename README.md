# SmartHire Dashboard Service

Dashboard-service owns the candidate dashboard read API for SCRUM-59. The frontend calls the API Gateway once. The gateway forwards the bearer token and request ID to this service without sending browser cookies.

```text
Frontend :5173 → API Gateway :3005 → Dashboard-service :3006
                                      ├── Identity :3001 (every request)
                                      ├── dashboard_db (MongoDB read model)
                                      ├── Recruitment :3002 ─┐
                                      └── Interview :3004 ───┴─ parallel on a miss
RabbitMQ → dashboard.candidate.changes → mark changed → prefetch → notify browser
```

## Local development

1. Use Node.js 22.24 or later. Start SmartHire Docker MongoDB and RabbitMQ from the dev-infrastructure repository. Never point the dashboard at another service's database.
2. Copy `.env.example` to `.env`. Configure a dedicated MongoDB user with read/write privileges in `dashboard_db` and a non-admin RabbitMQ consumer. The consumer needs configure access to its queue and two topic exchanges, write access to its queue for bindings, and read access to the queue and exchanges.
3. Supply a dedicated Ed25519 key pair. Only Dashboard-service receives `DASHBOARD_PRIVATE_KEY` (base64 DER PKCS8). Recruitment and Interview receive `DASHBOARD_PUBLIC_KEY` (base64 DER SPKI). Never commit these values. The two readers must trust the issuer `smarthire-dashboard-service`.
4. Configure `DASHBOARD_SERVICE_URL=http://127.0.0.1:3006` on the gateway. Start Identity, Recruitment, Interview and the gateway. Use HTTPS or a trusted internal network outside local development.
5. Run `npm ci` and `npm run dev`. Check [health](http://127.0.0.1:3006/health) and [readiness](http://127.0.0.1:3006/ready). Readiness returns HTTP 503 with ready=false if MongoDB is unavailable. A RabbitMQ-only outage returns HTTP 200 with ready=true and degraded=true because stored dashboards remain readable.
6. Sign in as a candidate at [SmartHire](http://localhost:5173/login). The dashboard is the protected home page.

## API and access control

`GET /api/v1/candidate/dashboard` returns `data.user`, `data.jobs`, `data.applications` and `data.interviews`. An empty list means no matching records. A null section means its source failed or returned data outside the expected contract.

Identity validates the browser session on every request. Only an active candidate can proceed. The service derives the candidate UUID from Identity and signs separate five-second, audience-specific dashboard tokens for downstream calls. The read database stores neither login credentials nor tokens. Missing or invalid credentials return 401, forbidden accounts return 403 and unavailable Identity returns 502.

## Read model and messaging

Each authenticated read checks Identity. Fresh data lasts 30 seconds by default. Missing or expired records trigger parallel API calls. Successful sections have independent timestamps. When a source is unavailable, the response labels saved sections in `data.stale` with their observation times for up to 24 hours. After that the section is unavailable. Identity failure or explicit downstream access denial stops the response.

## Change delivery

Configure both `DASHBOARD_OUTBOX_URL` and `RABBITMQ_URL` in each source service. Give each publisher permission to declare and write its own durable topic exchange. The dashboard consumer also needs to declare `dashboard.candidate.changes.dead` and send reports via the default exchange. Failed reports include event ID, routing key and reason and expire after one day.

- Interview requires its database owner to apply `scripts/dashboard-outbox.sql` once. Give the relay SELECT and UPDATE(pending) on dashboard_outbox. The triggers record changes in the same transaction as the business write.
- Recruitment requires read access to jobs and applications and read/write access to dashboard_outbox. On standalone MongoDB the relay scans selected fields every three seconds when healthy. It captures the latest state and can coalesce intermediate writes. Use a transactional writer outbox or change streams on a replica set before scaling to large collections.
- Both relays retry pending revisions until routed and confirmed. Preserve their version counters across deployments. Events carry eventId, version and data.candidateId (omitted for global job changes). Duplicate or older versions are ignored while the projection exists.
- Application and interview changes mark the affected projection stale and prefetch its source for existing dashboards. Job changes invalidate all job views for the next authenticated read. Pending reads cannot overwrite a newer revision. If prefetch fails, the durable invalidation still triggers a fresh read.

## Browser updates

Connect via the gateway at `/api/v1/candidate/dashboard/live` with the configured FRONTEND_ORIGIN. Use WSS in production. The first frame contains the bearer credential. The server verifies Identity before subscribing, sends update hints only and closes after five minutes for reauthentication. The client refetches over authenticated HTTP, reconnects with backoff and refreshes visible tabs every 35 seconds. When RabbitMQ is offline HTTP still works and the UI indicates periodic updates. Check /ready for broker and database status.

Run one Dashboard instance for immediate notifications. Multiple instances sharing the consumer queue require a separate fan-out channel to reach sockets on every instance. Polling continues to reconcile missed changes.

## Project layout

This service follows Common/clean-backend-starter. The server starts HTTP and WebSocket listeners. The composition container wires the application use cases to service clients, MongoDB and RabbitMQ. HTTP routes delegate to controllers in presentation. Domain entities and repository contracts define the read model. Shared contains response helpers, route constants and errors. Tests live under tests/unit.

## Contributing

Keep query orchestration in `src/application`, contracts in `src/domain`, adapters in `src/infrastructure`, HTTP handling in `src/presentation` and dependency wiring in `src/composition`. Future organization and admin dashboards need distinct access checks and read models. Commands such as job creation, applications and interview scheduling stay in the owning services.

Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` and `npm run build`. Run the compiled service with `npm start`.
