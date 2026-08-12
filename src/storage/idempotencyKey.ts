/**
 * Collision-safe composite key for the idempotency index.
 * Uses JSON encoding so segments may contain `::` without colliding.
 */
export function encodeIdempotencyLookupKey(
  userId: string,
  symbol: string,
  idempotencyKey: string,
): string {
  return JSON.stringify([userId, symbol, idempotencyKey]);
}
