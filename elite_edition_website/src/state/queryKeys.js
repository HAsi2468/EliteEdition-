/**
 * Canonical Hierarchical TanStack Query Keys
 * Ensures deterministic caching, scoped invalidation, and zero key collisions across ERP modules.
 */

export const queryKeys = {
  auth: {
    all: ['auth'],
    currentUser: () => ['auth', 'currentUser'],
  },
  printConfig: {
    all: ['printConfig'],
    detail: () => ['printConfig', 'detail'],
    systemLock: () => ['printConfig', 'systemLock'],
  },
  jobCards: {
    all: ['jobCards'],
    list: (filters = {}) => ['jobCards', 'list', filters],
    detail: (id) => ['jobCards', 'detail', id],
    nextNumber: (prefix) => ['jobCards', 'nextNumber', prefix || 'default'],
  },
  designs: {
    all: ['designs'],
    list: (filters = {}) => ['designs', 'list', filters],
    categories: (department) => ['designs', 'categories', department || 'all'],
  },
  designerTasks: {
    all: ['designerTasks'],
    list: (filters = {}) => ['designerTasks', 'list', filters],
    stats: (filters = {}) => ['designerTasks', 'stats', filters],
  },
  inventory: {
    all: ['inventory'],
    list: (filters = {}) => ['inventory', 'list', filters],
    catalog: (dept = 'default') => ['inventory', 'catalog', dept],
  },
  fabric: {
    all: ['fabric'],
    stock: (dept = 'digital_print') => ['fabric', 'stock', dept],
    stockByPanna: (dept = 'digital_print') => ['fabric', 'stockByPanna', dept],
    transactions: (filters = {}) => ['fabric', 'transactions', filters],
    challans: (filters = {}) => ['fabric', 'challans', filters],
    adjustments: () => ['fabric', 'adjustments'],
  },
  billing: {
    all: ['billing'],
    invoices: (filters = {}) => ['billing', 'invoices', filters],
    stats: (companyEntity = 'All') => ['billing', 'stats', companyEntity],
    customers: (companyEntity = 'All') => ['billing', 'customers', companyEntity],
    vendors: (companyEntity = 'All') => ['billing', 'vendors', companyEntity],
    items: (companyEntity = 'All') => ['billing', 'items', companyEntity],
    companySettings: (companyEntity = 'All') => ['billing', 'companySettings', companyEntity],
  },
  approvals: {
    all: ['approvals'],
    list: (filters = {}) => ['approvals', 'list', filters],
    stats: (companyEntity = 'All') => ['approvals', 'stats', companyEntity],
  },
  employees: {
    all: ['employees'],
    list: (filters = {}) => ['employees', 'list', filters],
    positions: () => ['employees', 'positions'],
    myOnboarding: () => ['employees', 'myOnboarding'],
  },
  communication: {
    all: ['communication'],
    groups: (userId = '') => ['communication', 'groups', userId],
    messages: (groupId) => ['communication', 'messages', groupId],
  },
};
