/**
 * The HTTP status behind a failed billing read, or `undefined` for anything
 * that was not an HTTP response (network error, missing provider, malformed
 * response).
 *
 * Checked by shape rather than `instanceof`: a page with two copies of
 * schematic-js has two `SchematicApiError` classes, and the shape matches both.
 */
export function httpStatus(error: Error | undefined): number | undefined {
  if (error === undefined || error.name !== "SchematicApiError") {
    return undefined;
  }
  const { status } = error as Error & { status?: unknown };
  return typeof status === "number" ? status : undefined;
}

const NOT_A_REFUSAL = new Set([401, 403, 429]);

/** The server turned the request down, not access, rate or the server itself. */
export function isRefusal(error: Error | undefined): boolean {
  const status = httpStatus(error);
  return (
    status !== undefined &&
    status >= 400 &&
    status < 500 &&
    !NOT_A_REFUSAL.has(status)
  );
}

/**
 * The server's own words for a refused write, or `undefined` when the
 * response carried none or the failure was about access, rate or the server
 * itself, so the host's translated message shows instead of the API's generic
 * English one.
 */
export function serverMessage(error: Error | undefined): string | undefined {
  // The API's flag check answers 404 with a bare "Not found".
  if (!isRefusal(error) || httpStatus(error) === 404) {
    return undefined;
  }
  const { body } = error as Error & { body?: unknown };
  if (typeof body !== "object" || body === null || !("error" in body)) {
    return undefined;
  }
  const message = (body as { error: unknown }).error;
  return typeof message === "string" && message !== "" ? message : undefined;
}
