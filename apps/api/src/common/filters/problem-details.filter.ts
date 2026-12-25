import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { REQUEST_ID_HEADER, type ProblemDetails } from '@sanad/shared';
import type { Request, Response } from 'express';

const STATUS_TITLES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { id?: string }>();

    const headerRequestId = request.headers[REQUEST_ID_HEADER];
    const requestId =
      typeof request.id === 'string'
        ? request.id
        : typeof headerRequestId === 'string'
          ? headerRequestId
          : 'unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let detail = 'حدث خطأ غير متوقع في الخادم.';
    let errors: Record<string, string[]> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();

      if (typeof body === 'string') {
        detail = body;
      } else if (typeof body === 'object' && body !== null) {
        const record = body as Record<string, unknown>;
        if (typeof record['message'] === 'string') {
          detail = record['message'];
        } else if (Array.isArray(record['message'])) {
          detail = record['message'].map(String).join(', ');
        } else if (typeof record['detail'] === 'string') {
          detail = record['detail'];
        } else if (status === HttpStatus.SERVICE_UNAVAILABLE) {
          detail = 'الخدمة غير متاحة مؤقتًا.';
        }

        if (
          record['errors'] &&
          typeof record['errors'] === 'object' &&
          !Array.isArray(record['errors'])
        ) {
          errors = record['errors'] as Record<string, string[]>;
        }
      }
    } else if (isPrismaUniqueError(exception)) {
      status = HttpStatus.CONFLICT;
      detail = 'السجل المطلوب موجود مسبقًا.';
    } else if (isPrismaNotFoundError(exception)) {
      status = HttpStatus.NOT_FOUND;
      detail = 'السجل المطلوب غير موجود.';
    } else {
      // Fail closed: log error internally without leaking stack traces or internals to client.
      this.logger.error(
        `Unhandled exception [requestId=${requestId}]: ${
          exception instanceof Error ? exception.message : 'Unknown error'
        }`,
      );
    }

    const problem: ProblemDetails = {
      type: `https://sanad.local/errors/${status}`,
      title: STATUS_TITLES[status] ?? 'Error',
      status,
      detail,
      instance: request.originalUrl || request.url,
      requestId,
      ...(errors ? { errors } : {}),
    };

    response.setHeader(REQUEST_ID_HEADER, requestId);
    response.status(status).type('application/problem+json').json(problem);
  }
}

function isPrismaUniqueError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: unknown }).code === 'P2002'
  );
}

function isPrismaNotFoundError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: unknown }).code === 'P2025'
  );
}
