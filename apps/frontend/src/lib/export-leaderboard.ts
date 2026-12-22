import type { Column } from 'write-excel-file/browser';
import api from './api';

export interface LbEntry {
  username: string; avatarUrl: string | null;
  totalCostUsd: string | null; totalInputTokens: string | null;
  totalOutputTokens: string | null; totalCacheReadTokens: string | null; totalCacheWriteTokens: string | null;
}
export interface LbResponse { leaderboard: LbEntry[]; total: number; period: string; }
export type Period = 'all_time' | 'monthly' | 'weekly' | 'daily';

// the API caps `limit` at 100
const EXPORT_BATCH = 100;

function num(v: string | null): number { return parseFloat(v ?? '0') || 0; }

async function fetchAllEntries(period: Period): Promise<LbEntry[]> {
  // keyed by username: a sync mid-export can shift someone onto a second page
  const byUser = new Map<string, LbEntry>();
  let offset = 0;
  let total = 0;
  do {
    const { data } = await api.get<LbResponse>('/api/leaderboard', { params: { limit: EXPORT_BATCH, offset, period } });
    if (data.leaderboard.length === 0) break;
    for (const e of data.leaderboard) if (!byUser.has(e.username)) byUser.set(e.username, e);
    offset += data.leaderboard.length;
    total = data.total;
  } while (offset < total);
  return [...byUser.values()];
}

function numberColumn(header: string, width: number, format: string, value: (e: LbEntry, i: number) => number): Column<LbEntry> {
  return { header: { value: header, fontWeight: 'bold', align: 'right' }, width, cell: (e, i) => ({ type: Number, value: value(e, i), format }) };
}

function textColumn(header: string, width: number, value: (e: LbEntry) => string): Column<LbEntry> {
  return { header: { value: header, fontWeight: 'bold' }, width, cell: e => ({ type: String, value: value(e) }) };
}

export async function exportLeaderboard(period: Period, periodLabel: string): Promise<void> {
  const [entries, { default: writeExcelFile }] = await Promise.all([
    fetchAllEntries(period),
    import('write-excel-file/browser'),
  ]);

  const columns: Column<LbEntry>[] = [
    numberColumn('Rank', 8, '0', (_, i) => i + 1),
    textColumn('Username', 26, e => e.username),
    numberColumn('Input tokens', 18, '#,##0', e => num(e.totalInputTokens)),
    numberColumn('Output tokens', 18, '#,##0', e => num(e.totalOutputTokens)),
    numberColumn('Cache read tokens', 20, '#,##0', e => num(e.totalCacheReadTokens)),
    numberColumn('Cache write tokens', 20, '#,##0', e => num(e.totalCacheWriteTokens)),
    numberColumn('Total tokens', 20, '#,##0', e => num(e.totalInputTokens) + num(e.totalOutputTokens) + num(e.totalCacheReadTokens) + num(e.totalCacheWriteTokens)),
    numberColumn('Cost (USD)', 14, '$#,##0.00', e => num(e.totalCostUsd)),
    textColumn('Profile URL', 42, e => `${window.location.origin}/${encodeURIComponent(e.username)}`),
  ];

  const date = new Date().toISOString().slice(0, 10);
  await writeExcelFile(entries, { columns, sheet: periodLabel, stickyRowsCount: 1 })
    .toFile(`amigmi-leaderboard-${period.replace('_', '-')}-${date}.xlsx`);
}
