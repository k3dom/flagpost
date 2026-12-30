/**
 * Carries the bearer token from X's own requests, which only a script in the
 * page's world sees. That script stops once the event is cancelled. The name
 * has a module of its own, because the script would otherwise bundle Effect.
 */
export const TOKEN_EVENT = 'flagpost:token'
