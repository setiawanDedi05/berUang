type AuthDebugError = {
  name?: string;
  message?: string;
  code?: string;
  status?: number;
};

/** Logs safe authentication diagnostics only in development builds. */
export function logAuthDebug(event: string, error?: unknown): void {
  if (process.env.NODE_ENV !== 'development') {
    return;
  }

  if (!error || typeof error !== 'object') {
    console.debug(`[auth] ${event}`);
    return;
  }

  const detail = error as AuthDebugError;
  console.debug(`[auth] ${event}`, {
    name: detail.name,
    code: detail.code,
    status: detail.status,
    message: detail.message,
  });
}
