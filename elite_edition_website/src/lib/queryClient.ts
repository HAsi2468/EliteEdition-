import { QueryClient, useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';

/**
 * Skips redundant retries on client errors (4xx), auth expiry, or manual cancellations.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false;
  const err = error as { status?: number; isCanceled?: boolean; isAuthError?: boolean } | null;
  if (!err) return true;
  if (err.isCanceled || err.isAuthError) return false;
  if (typeof err.status === 'number' && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429) {
    return false;
  }
  return true;
}

export const erpQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: shouldRetryQuery,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

export interface OptimisticMutationOptions<TData, TVariables, TCache> {
  queryKey: QueryKey;
  mutationFn: (variables: TVariables) => Promise<TData>;
  updater: (previous: TCache | undefined, variables: TVariables) => TCache;
  onSuccess?: (data: TData, variables: TVariables) => void;
  onRollback?: (error: unknown, variables: TVariables, previous: TCache | undefined) => void;
  invalidateOnSettled?: boolean;
}

/**
 * Reusable TanStack Query mutation hook with instant optimistic cache updates
 * and automatic rollback to the previous snapshot if the server request fails.
 */
export function useOptimisticMutation<TData = unknown, TVariables = void, TCache = unknown>(
  options: OptimisticMutationOptions<TData, TVariables, TCache>
) {
  const queryClient = useQueryClient();
  const {
    queryKey,
    mutationFn,
    updater,
    onSuccess,
    onRollback,
    invalidateOnSettled = true,
  } = options;

  return useMutation<TData, unknown, TVariables, { previous: TCache | undefined }>({
    mutationFn,
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<TCache>(queryKey);
      queryClient.setQueryData<TCache>(queryKey, (old) => updater(old, variables));
      return { previous };
    },
    onError: (error, variables, context) => {
      if (context && 'previous' in context) {
        queryClient.setQueryData<TCache>(queryKey, context.previous);
      }
      if (onRollback) {
        onRollback(error, variables, context?.previous);
      }
    },
    onSuccess: (data, variables) => {
      if (onSuccess) onSuccess(data, variables);
    },
    onSettled: () => {
      if (invalidateOnSettled) {
        queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}
