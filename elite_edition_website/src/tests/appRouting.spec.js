import { describe, it, expect } from 'vitest';
import {
  getDepartmentForTab,
  parseHashRoute,
  resolveActiveRoute,
  getCanonicalHashForTab,
} from '../utils/appRouting';

describe('appRouting business logic', () => {
  it('parses hash route paths and query strings', () => {
    const parsed = parseHashRoute('#/jobcards_billing?company=EDP');
    expect(parsed.path).toBe('jobcards_billing');
    expect(parsed.query).toEqual({ company: 'EDP' });
    expect(parsed.queryString).toBe('?company=EDP');
  });

  it('resolves aliases and department mappings cleanly', () => {
    expect(resolveActiveRoute('#printing')).toMatchObject({ tab: 'jobcards_printing_log', dept: 'digital_print' });
    expect(resolveActiveRoute('#fusing')).toMatchObject({ tab: 'jobcards_fusing_log', dept: 'digital_print' });
    expect(getDepartmentForTab('ef_rfd')).toBe('elite_fabtex');
    expect(getDepartmentForTab('es_invoices')).toBe('stitching');
  });

  it('produces canonical hashes and detects unknown routes', () => {
    expect(getCanonicalHashForTab('jobcards_printing_log')).toBe('#printing');
    expect(getCanonicalHashForTab('task_management', '?id=1')).toBe('#tasks?id=1');
    expect(resolveActiveRoute('#totally-unknown-route').isNotFound).toBe(true);
  });
});
