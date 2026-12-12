/**
 * Scalable Domain API Barrel
 * Composes focused domain API modules into the unified `api` facade while also
 * exporting bounded domain clients (`authApi`, `billingApi`, `fabricApi`, etc.)
 * and standardized `ApiClientError` / `extractErrorMessage` utilities.
 */

export * from './errors';
export * from './client';

import { httpMethods } from './client';
import { authApi } from './modules/auth.api';
import { inventoryApi } from './modules/inventory.api';
import { reportsApi } from './modules/reports.api';
import { jobCardsApi } from './modules/jobCards.api';
import { designsApi } from './modules/designs.api';
import { fabricApi } from './modules/fabric.api';
import { billingApi } from './modules/billing.api';
import { logisticsApi } from './modules/logistics.api';
import { workspaceAdminApi } from './modules/workspaceAdmin.api';

function bindSlice(slice, target) {
  const bound = {};
  for (const [key, val] of Object.entries(slice)) {
    bound[key] = typeof val === 'function' ? val.bind(target) : val;
  }
  return bound;
}

export const api = {
  ...httpMethods,
  ...authApi,
  ...inventoryApi,
  ...reportsApi,
  ...jobCardsApi,
  ...designsApi,
  ...fabricApi,
  ...billingApi,
  ...logisticsApi,
  ...workspaceAdminApi,
};

const boundAuthApi = bindSlice(authApi, api);
const boundInventoryApi = bindSlice(inventoryApi, api);
const boundReportsApi = bindSlice(reportsApi, api);
const boundJobCardsApi = bindSlice(jobCardsApi, api);
const boundDesignsApi = bindSlice(designsApi, api);
const boundFabricApi = bindSlice(fabricApi, api);
const boundBillingApi = bindSlice(billingApi, api);
const boundLogisticsApi = bindSlice(logisticsApi, api);
const boundWorkspaceAdminApi = bindSlice(workspaceAdminApi, api);

export {
  boundAuthApi as authApi,
  boundInventoryApi as inventoryApi,
  boundReportsApi as reportsApi,
  boundJobCardsApi as jobCardsApi,
  boundDesignsApi as designsApi,
  boundFabricApi as fabricApi,
  boundBillingApi as billingApi,
  boundLogisticsApi as logisticsApi,
  boundWorkspaceAdminApi as workspaceAdminApi,
};

export default api;
