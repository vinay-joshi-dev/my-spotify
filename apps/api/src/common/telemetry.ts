import * as Sentry from '@sentry/node';
import { trace } from '@opentelemetry/api';

export function initObservability(): void {
  const dsn = process.env.SENTRY_DSN;
  if (dsn && dsn.trim().length > 0) {
    Sentry.init({
      dsn,
      environment: process.env.NODE_ENV || 'development',
      tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.2 : 1.0,
    });
  }
}

export function getTracer() {
  return trace.getTracer('sonora-api');
}
