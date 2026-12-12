/**
 * Reusable Domain TanStack Query Hooks
 * Decouples server data fetching, caching, and domain invalidation from UI components.
 */
import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  api,
  billingApi,
  designsApi,
  fabricApi,
  inventoryApi,
  jobCardsApi,
  logisticsApi,
  workspaceAdminApi,
} from '../../api';
import { queryKeys } from '../queryKeys';

export function usePrintConfigQuery(options = {}) {
  return useQuery({
    queryKey: queryKeys.printConfig.detail(),
    queryFn: () => logisticsApi.getPrintConfig(),
    staleTime: 30_000,
    ...options,
  });
}

export function useSystemLockQuery(options = {}) {
  return useQuery({
    queryKey: queryKeys.printConfig.systemLock(),
    queryFn: () => logisticsApi.getSystemLockStatus(),
    staleTime: 15_000,
    ...options,
  });
}

export function useJobCardsQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: queryKeys.jobCards.list(params),
    queryFn: () => jobCardsApi.getJobCards(params),
    ...options,
  });
}

export function useDesignsQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: queryKeys.designs.list(params),
    queryFn: () => designsApi.getDesigns(params),
    staleTime: 30_000,
    ...options,
  });
}

export function useDesignerTasksQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: queryKeys.designerTasks.list(params),
    queryFn: () => designsApi.getDesignerTasks(params),
    ...options,
  });
}

export function useDesignerStatsQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: queryKeys.designerTasks.stats(params),
    queryFn: () => designsApi.getDesignerStats(params),
    ...options,
  });
}

export function useInventoryQuery(search = '', options = {}) {
  return useQuery({
    queryKey: queryKeys.inventory.list({ search }),
    queryFn: () => inventoryApi.getInventory(search),
    ...options,
  });
}

export function useBillingInvoicesQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: queryKeys.billing.invoices(params),
    queryFn: () => billingApi.getBillingInvoices(params),
    ...options,
  });
}

export function useBillingStatsQuery(companyEntity = 'Elite Online', options = {}) {
  return useQuery({
    queryKey: queryKeys.billing.stats(companyEntity),
    queryFn: () => billingApi.getBillingDashboardStats(companyEntity),
    ...options,
  });
}

export function useFabricStockQuery(department = 'digital_print', options = {}) {
  return useQuery({
    queryKey: queryKeys.fabric.stock(department),
    queryFn: () => fabricApi.getFabricStock(department),
    ...options,
  });
}

export function useFabricStockByPannaQuery(department = 'digital_print', options = {}) {
  return useQuery({
    queryKey: queryKeys.fabric.stockByPanna(department),
    queryFn: () => fabricApi.getFabricStockByPanna(department),
    ...options,
  });
}

export function useChangeApprovalStatsQuery(companyEntity = 'All', options = {}) {
  return useQuery({
    queryKey: queryKeys.approvals.stats(companyEntity),
    queryFn: () => workspaceAdminApi.getChangeApprovalStats(companyEntity),
    ...options,
  });
}

/**
 * Returns an imperative helper to invalidate domain query trees cleanly after mutations/socket updates.
 */
export function useInvalidateDomainQueries() {
  const queryClient = useQueryClient();
  return useCallback(
    (domainKey) => {
      if (domainKey && queryKeys[domainKey]?.all) {
        return queryClient.invalidateQueries({ queryKey: queryKeys[domainKey].all });
      }
      return queryClient.invalidateQueries();
    },
    [queryClient]
  );
}

export { api };
