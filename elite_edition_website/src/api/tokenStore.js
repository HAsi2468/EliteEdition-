/**
 * Zero-dependency In-Memory Access Token Store
 * Shared leaf module between HTTP transport (`api/client`) and silent refresh
 * (`services/authInterceptor`) so module initialization stays strictly acyclic.
 */
let inMemoryAccessToken = null;

export const setInMemoryToken = (token) => {
  inMemoryAccessToken = token;
};

export const getInMemoryToken = () => inMemoryAccessToken;

export const getAccessToken = () => inMemoryAccessToken;
