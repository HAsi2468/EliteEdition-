import { describe, it, expect } from 'vitest';
import {
  TP_JOB_AUTO_SPLIT,
  stripJobPrefix,
  parseJobNoTokens,
  jobsMatch,
  formatJobShortLabel,
  resolveTpRowSelectValue,
  resolveTpRowPayloadJobNo,
  computeMultiJobAllocations,
} from '../utils/challanMultiJobHelper';

describe('challanMultiJobHelper', () => {
  it('parses comma/prefix multi-job strings without emitting phantom JOB tokens', () => {
    expect(parseJobNoTokens('JOB NO.- 3698,3702,3700')).toEqual(['3698', '3702', '3700']);
    expect(parseJobNoTokens('JOB NO.- 3698, JOB NO.- 3702, JOB NO.- 3700')).toEqual(['3698', '3702', '3700']);
    expect(parseJobNoTokens('3698, 3700, 3698')).toEqual(['3698', '3700']);
    expect(parseJobNoTokens('')).toEqual([]);
  });

  it('formats compact clean job labels instead of truncating to Job #JOB', () => {
    expect(formatJobShortLabel('JOB NO.- 3698', 'ED-850')).toBe('#3698 · ED-850');
    expect(formatJobShortLabel('JOB NO.- 3702', 'ED-915', 688)).toBe('#3702 · ED-915 (688.0m)');
  });

  it('keeps UI dropdown selection and saved payload consistent (WYSIWYG)', () => {
    const selectedJobs = [
      { jobNo: 'JOB NO.- 3698', designNo: 'ED-850' },
      { jobNo: 'JOB NO.- 3702', designNo: 'ED-915' },
    ];
    // Blank defaults visually and in payload to first selected job
    expect(resolveTpRowSelectValue('', selectedJobs)).toBe('JOB NO.- 3698');
    expect(resolveTpRowPayloadJobNo('', selectedJobs)).toBe('JOB NO.- 3698');

    // Explicit auto-split keeps split in UI and sends empty string in payload
    expect(resolveTpRowSelectValue(TP_JOB_AUTO_SPLIT, selectedJobs)).toBe(TP_JOB_AUTO_SPLIT);
    expect(resolveTpRowPayloadJobNo(TP_JOB_AUTO_SPLIT, selectedJobs)).toBe('');

    // Explicit job tag preserves canonical jobNo
    expect(resolveTpRowPayloadJobNo('3702', selectedJobs)).toBe('JOB NO.- 3702');
  });

  it('computes accurate per-job allocations for explicit and auto-split TPs', () => {
    const selectedJobs = [
      { jobNo: 'JOB NO.- 3698', designNo: 'ED-850', matched: { freshMtr: '245.75', deliveredMtr: 0 } },
      { jobNo: 'JOB NO.- 3702', designNo: 'ED-915', matched: { freshMtr: '688', deliveredMtr: 0 } },
      { jobNo: 'JOB NO.- 3700', designNo: 'ED-913', matched: { freshMtr: '703', deliveredMtr: 0 } },
    ];
    const tpDetails = [
      { tpNo: 1, tpMeter: '245.75', jobNo: 'JOB NO.- 3698' },
      { tpNo: 2, tpMeter: '300', jobNo: 'JOB NO.- 3702' },
    ];
    const allocs = computeMultiJobAllocations(selectedJobs, tpDetails);
    expect(allocs[0]).toMatchObject({
      jobNo: 'JOB NO.- 3698',
      assignedMtr: 245.75,
      remainingMtr: 0,
      isComplete: true,
      isOver: false,
    });
    expect(allocs[1]).toMatchObject({
      jobNo: 'JOB NO.- 3702',
      assignedMtr: 300,
      remainingMtr: 388,
      isComplete: false,
      isOver: false,
    });
    expect(allocs[2]).toMatchObject({
      jobNo: 'JOB NO.- 3700',
      assignedMtr: 0,
      remainingMtr: 703,
      isComplete: false,
    });
  });

  it('matches older short/prefixed job card numbers accurately without collapsing partial typing', () => {
    expect(stripJobPrefix('JOB NO.- 3552')).toBe('3552');
    expect(parseJobNoTokens('JOB NO.- 3552, 3200')).toEqual(['3552', '3200']);
    expect(parseJobNoTokens('JOB NO.- 3552, 3')).toEqual(['3552', '3']);
    expect(jobsMatch('JOB NO.- 3552', '3552')).toBe(true);
    expect(jobsMatch('JOB NO.- 355', '3552')).toBe(false);
    expect(jobsMatch('3200', 'JOB NO.- 3200')).toBe(true);
  });
});
