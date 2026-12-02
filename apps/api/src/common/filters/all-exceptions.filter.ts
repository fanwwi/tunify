import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import crypto from 'crypto';

const SENSITIVE_KEY_PATTERN =
  /pass(word)?|token|secret|authorization|cookie|api[-_]?key|credential/i;

function sanitizeForLogs(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value.length > 300) return `${value.slice(0, 300)}...[truncated]`;
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeForLogs(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeForLogs(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function inferErrorCode(status: number, rawCode?: string, rawMessage?: string): string {
  if (rawCode && typeof rawCode === 'string') return rawCode;
  const msg = (rawMessage || '').toLowerCase();
  if (msg.includes('quota')) return 'QUOTA_EXCEEDED';
  if (msg.includes('reuse detected')) return 'REFRESH_REUSE_DETECTED';
  if (msg.includes('invalid email') || msg.includes('invalid credentials') || msg.includes('password is incorrect')) {
    return 'INVALID_CREDENTIALS';
  }
  if (msg.includes('suspended')) return 'ACCOUNT_SUSPENDED';
  if (msg.includes('only one administrator') || msg.includes('sole administrator')) {
    return 'SINGLE_ADMIN_PROTECTED';
  }
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return 'BAD_REQUEST';
    case HttpStatus.UNAUTHORIZED:
      return 'UNAUTHORIZED';
    case HttpStatus.FORBIDDEN:
      return 'FORBIDDEN';
    case HttpStatus.NOT_FOUND:
      return 'NOT_FOUND';
    case HttpStatus.CONFLICT:
      return 'CONFLICT';
    case HttpStatus.TOO_MANY_REQUESTS:
      return 'RATE_LIMITED';
    case HttpStatus.SERVICE_UNAVAILABLE:
      return 'SERVICE_UNAVAILABLE';
    default:
      return status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR';
  }
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTPException');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request & { requestId?: string }>();
    const res = ctx.getResponse<Response>();

    const requestId =
      req.requestId ||
      (typeof req.headers['x-request-id'] === 'string'
        ? req.headers['x-request-id']
        : crypto.randomUUID());

    res.setHeader('X-Request-Id', requestId);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let clientMessage = 'Internal server error';
    let errorCode = 'INTERNAL_ERROR';
    let extraSafeFields: Record<string, unknown> = {};

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const response = exception.getResponse();

      if (typeof response === 'string') {
        clientMessage = status >= 500 ? 'Internal server error' : response;
        errorCode = inferErrorCode(status, undefined, response);
      } else if (response && typeof response === 'object') {
        const body = response as Record<string, unknown>;
        const rawMsg = Array.isArray(body.message)
          ? String(body.message[0] || '')
          : typeof body.message === 'string'
            ? body.message
            : exception.message;

        errorCode = inferErrorCode(
          status,
          typeof body.code === 'string'
            ? body.code
            : typeof body.errorCode === 'string'
              ? body.errorCode
              : undefined,
          rawMsg,
        );
        clientMessage = status >= 500 ? 'Internal server error' : rawMsg || 'Request error';

        // Pass through strictly safe domain fields (e.g., retryAfter, quotaResetNote)
        if (typeof body.retryAfter === 'number') {
          extraSafeFields.retryAfter = body.retryAfter;
        }
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        errorCode = 'CONFLICT';
        clientMessage = 'Resource already exists';
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        errorCode = 'NOT_FOUND';
        clientMessage = 'Resource not found';
      } else {
        status = HttpStatus.INTERNAL_SERVER_ERROR;
        errorCode = 'DATABASE_ERROR';
        clientMessage = 'Internal server error';
      }
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = HttpStatus.BAD_REQUEST;
      errorCode = 'BAD_REQUEST';
      clientMessage = 'Invalid request data';
    } else if (exception instanceof Prisma.PrismaClientUnknownRequestError) {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      errorCode = 'DATABASE_ERROR';
      clientMessage = 'Internal server error';
    }

    // Safe structured server log (never logs secrets or auth headers)
    const logPayload = {
      requestId,
      method: req.method,
      path: req.originalUrl || req.url,
      status,
      errorCode,
      query: sanitizeForLogs(req.query),
    };

    if (status >= 500) {
      const errObj = exception instanceof Error ? exception : new Error(String(exception));
      this.logger.error(
        `[${requestId}] ${req.method} ${logPayload.path} -> ${status} (${errorCode}): ${errObj.message}`,
        errObj.stack,
      );
    } else if (status === HttpStatus.TOO_MANY_REQUESTS || status === HttpStatus.FORBIDDEN) {
      this.logger.warn(
        `[${requestId}] ${req.method} ${logPayload.path} -> ${status} (${errorCode})`,
      );
    }

    res.status(status).json({
      statusCode: status,
      errorCode,
      code: errorCode,
      message: clientMessage,
      requestId,
      timestamp: new Date().toISOString(),
      ...extraSafeFields,
    });
  }
}
