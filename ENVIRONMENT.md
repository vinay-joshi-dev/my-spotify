# Sonora — Environment Variables

Copy `.env.example` to `.env` at the repository root (and symlink or copy into `apps/api/.env`, `apps/web/.env`, `apps/worker/.env`, `packages/database/.env` as needed, or load from root).

| Variable | Description | Example |
| --- | --- | --- |
| `NODE_ENV` | Runtime environment | `development` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:postgres@localhost:5432/sonora?schema=public` |
| `REDIS_URL` | Redis connection URL for BullMQ & cache | `redis://localhost:6379` |
| `APP_URL` | Public web frontend URL | `http://localhost:3000` |
| `API_URL` | Public NestJS API URL | `http://localhost:4000` |
| `NEXT_PUBLIC_API_URL` | Browser-accessible API URL | `http://localhost:4000` |
| `NEXT_PUBLIC_WS_URL` | Browser-accessible WebSocket URL | `http://localhost:4000` |
| `BETTER_AUTH_SECRET` | 32+ char secret for session signing | `change-me-super-secret-32-chars-minimum` |
| `BETTER_AUTH_URL` | Auth base URL | `http://localhost:4000` |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID (optional in dev) | `...apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret | `...` |
| `STREAM_SIGNING_SECRET` | HMAC secret for expiring audio stream URLs | `change-me-stream-hmac-secret-32-chars` |
| `STORAGE_DRIVER` | `s3` (MinIO/AWS S3) or `local` (dev filesystem) | `local` |
| `STORAGE_LOCAL_DIR` | Local storage root when `STORAGE_DRIVER=local` | `./storage` |
| `S3_ENDPOINT` | S3 / MinIO endpoint | `http://localhost:9000` |
| `S3_REGION` | S3 region | `us-east-1` |
| `S3_BUCKET` | Private bucket for originals & transcoded streams | `sonora-media` |
| `S3_ACCESS_KEY_ID` | S3 access key | `minioadmin` |
| `S3_SECRET_ACCESS_KEY` | S3 secret key | `minioadmin` |
| `CDN_BASE_URL` | Optional CDN prefix for public artwork / edge streams | `http://localhost:4000/api/v1/streaming` |
| `STRIPE_SECRET_KEY` | Stripe secret key (test mode supported) | `sk_test_...` |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret | `whsec_...` |
| `RAZORPAY_KEY_ID` | Razorpay key ID (India market) | `rzp_test_...` |
| `RAZORPAY_KEY_SECRET` | Razorpay key secret | `...` |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook secret | `...` |
| `SENTRY_DSN` | Optional Sentry DSN | `` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Optional OpenTelemetry collector endpoint | `` |
| `SMTP_HOST` | Optional SMTP host for email verification/reset | `localhost` |
| `SMTP_PORT` | SMTP port | `1025` |
