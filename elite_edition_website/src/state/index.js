/**
 * Centralized Frontend State & Cache Barrel
 */
export { erpQueryClient, shouldRetryQuery, useOptimisticMutation } from '../lib/queryClient';
export { queryKeys } from './queryKeys';
export { AppStateProvider, useAppState } from './AppStateContext';
export { SocketProvider, useSocket } from '../contexts/SocketContext';
export * from './hooks/useErpQueries';
