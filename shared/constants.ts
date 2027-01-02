/**
 * Shared constants used by both the server and the client.
 *
 * Keep this file dependency-free (no imports, no I/O) so anything can
 * safely import from it.
 */

/** Progress percentage at/above which a book counts as completed. */
export const COMPLETION_THRESHOLD = 0.98;
