import React from 'react';

/** Shared pagination controls for GST outward, inward, and TDS register tables. */
export default function GstPaginationBar({ page, pageSize, totalCount, onPageChange }) {
  if (totalCount <= pageSize) return null;

  const startItem = (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, totalCount);

  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', fontSize: '0.78rem', color: 'var(--text-muted, #64748b)' }}>
      <span>Showing {startItem}–{endItem} of {totalCount}</span>
      <div style={{ display: 'flex', gap: '0.4rem' }}>
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid var(--border-color, #e2e8f0)', background: 'var(--bg-input, #fff)', color: 'var(--text-primary, #0f172a)', cursor: page <= 1 ? 'not-allowed' : 'pointer' }}
        >
          Prev
        </button>
        <button
          type="button"
          disabled={page * pageSize >= totalCount}
          onClick={() => onPageChange(page + 1)}
          style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid var(--border-color, #e2e8f0)', background: 'var(--bg-input, #fff)', color: 'var(--text-primary, #0f172a)', cursor: page * pageSize >= totalCount ? 'not-allowed' : 'pointer' }}
        >
          Next
        </button>
      </div>
    </div>
  );
}
