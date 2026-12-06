import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export const RAW_RESPONSE_KEY = 'sonora_raw_response';

@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{ url?: string }>();
    const url = req?.url ?? '';
    if (url.startsWith('/api/v1/streaming/play') || url.startsWith('/api/v1/streaming/artwork')) {
      return next.handle();
    }

    return next.handle().pipe(
      map((payload: unknown) => {
        if (
          payload &&
          typeof payload === 'object' &&
          'success' in payload &&
          typeof (payload as { success: unknown }).success === 'boolean'
        ) {
          return payload;
        }
        if (
          payload &&
          typeof payload === 'object' &&
          'data' in payload &&
          'meta' in payload
        ) {
          const paged = payload as { data: unknown; meta: unknown };
          return {
            success: true,
            data: paged.data,
            meta: paged.meta,
          };
        }
        return {
          success: true,
          data: payload,
        };
      })
    );
  }
}
