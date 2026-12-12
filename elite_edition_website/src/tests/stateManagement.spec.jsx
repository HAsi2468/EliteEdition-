// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { erpQueryClient, shouldRetryQuery } from '../lib/queryClient';
import { queryKeys } from '../state/queryKeys';
import { AppStateProvider, useAppState } from '../state/AppStateContext';

function ConsumerProbe() {
  const { user, activeCompany, isAdmin, setUser, setActiveCompany } = useAppState();
  return (
    <div>
      <span data-testid="company">{activeCompany}</span>
      <span data-testid="user">{user?.name || 'anon'}</span>
      <span data-testid="admin">{String(isAdmin)}</span>
      <button onClick={() => setUser({ name: 'Test Admin', role: 'admin' })}>set-user</button>
      <button onClick={() => setActiveCompany('elite_stitching')}>set-company</button>
    </div>
  );
}

describe('State Management & Query Layer', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('produces deterministic hierarchical query keys', () => {
    expect(queryKeys.jobCards.list({ status: 'Pending' })).toEqual(['jobCards', 'list', { status: 'Pending' }]);
    expect(queryKeys.fabric.stock('digital_print')).toEqual(['fabric', 'stock', 'digital_print']);
    expect(queryKeys.billing.stats('EXEDP')).toEqual(['billing', 'stats', 'EXEDP']);
  });

  it('skips retries for 4xx auth/validation errors and canceled requests', () => {
    expect(shouldRetryQuery(0, { status: 401 })).toBe(false);
    expect(shouldRetryQuery(0, { status: 404 })).toBe(false);
    expect(shouldRetryQuery(0, { isCanceled: true })).toBe(false);
    expect(shouldRetryQuery(0, { status: 503 })).toBe(true);
    expect(shouldRetryQuery(1, { status: 503 })).toBe(false);
  });

  it('syncs user and activeCompany state inside AppStateProvider and localStorage', async () => {
    render(
      <QueryClientProvider client={erpQueryClient}>
        <AppStateProvider>
          <ConsumerProbe />
        </AppStateProvider>
      </QueryClientProvider>
    );

    expect(screen.getByTestId('company').textContent).toBe('digital_print');
    expect(screen.getByTestId('user').textContent).toBe('anon');

    await act(async () => {
      screen.getByText('set-user').click();
      screen.getByText('set-company').click();
    });

    expect(screen.getByTestId('user').textContent).toBe('Test Admin');
    expect(screen.getByTestId('admin').textContent).toBe('true');
    expect(screen.getByTestId('company').textContent).toBe('elite_stitching');
    expect(localStorage.getItem('elite_active_department')).toBe('elite_stitching');
  });
});
