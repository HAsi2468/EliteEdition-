/**
 * Backward-Compatible API Barrel
 * All transport, error handling, and domain endpoints now live under `src/api/`.
 * Existing imports from `../services/api` continue working seamlessly.
 */
export * from '../api';
export { default } from '../api';
