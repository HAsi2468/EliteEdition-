/**
 * Re-exports from unified erpDeepLink utility so all billing/challan imports stay consistent
 * without duplicating routing tables.
 */
export {
  ERP_DEEPLINK_EVENT,
  BILLING_DEEPLINK_EVENT,
  normalizeDeepLinkEntity,
  inferEntityFromDocRef,
  resolveBillingRouteTarget,
  resolveModuleRouteTarget,
  dispatchErpDeepLink as dispatchBillingDeepLink,
  peekErpDeepLink as peekBillingDeepLink,
  clearErpDeepLink as clearBillingDeepLink,
} from './erpDeepLink';
