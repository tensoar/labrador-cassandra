import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns3,
  Rows3,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import type { DataRow, SortState } from '../utils/dataUtils';
import { CellDetailModal } from './modals/CellDetailModal';

interface DataTableProps {
  columns: string[];
  rows: DataRow[];
  sort: SortState;
  onSortChange: (next: SortState) => void;
}

export function DataTable({ columns, rows, sort, onSortChange }: DataTableProps) {
  const { t } = useI18n();
  const defaultPageSize = useAppStore((s) => s.settings.defaultPageSize);

  const [pageSize, setPageSize] = useState(defaultPageSize || 50);
  const [page, setPage] = useState(1);
  const [jumpValue, setJumpValue] = useState('1');
  const [compact, setCompact] = useState(false);
  const [hiddenCols, setHiddenCols] = useState<string[]>([]);
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [detailCell, setDetailCell] = useState<{
    column: string;
    value: unknown;
  } | null>(null);

  useEffect(() => {
    setPageSize(defaultPageSize || 50);
  }, [defaultPageSize]);

  useEffect(() => {
    setHiddenCols([]);
    setPage(1);
  }, [columns]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  useEffect(() => {
    setJumpValue(String(page));
  }, [page]);

  const visibleColumns = useMemo(
    () => columns.filter((c) => !hiddenCols.includes(c)),
    [columns, hiddenCols]
  );

  const pageRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return rows.slice(start, start + pageSize);
  }, [rows, page, pageSize]);

  const cycleSort = (col: string) => {
    if (sort.column !== col) {
      onSortChange({ column: col, direction: 'asc' });
    } else if (sort.direction === 'asc') {
      onSortChange({ column: col, direction: 'desc' });
    } else {
      onSortChange({ column: null, direction: null });
    }
  };

  const handleJump = () => {
    const num = Number(jumpValue);
    if (!Number.isFinite(num)) return;
    setPage(Math.min(Math.max(1, Math.round(num)), totalPages));
  };

  const toggleColumnVisibility = (col: string) => {
    setHiddenCols((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  if (rows.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-10 text-center">
        <p className="text-sm font-medium text-ink-secondary">
          {t('results.noMatchingRows')}
        </p>
        <p className="mt-1 text-xs text-ink-muted">{t('results.noMatchingHint')}</p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Compact table controls strip */}
      <div className="flex shrink-0 items-center justify-end gap-2 border-b border-line bg-surface-muted/30 px-3 py-1.5">
        <button
          type="button"
          onClick={() => setCompact((v) => !v)}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
        >
          <Rows3 className="h-3.5 w-3.5" />
          <span>{compact ? t('results.compact') : t('results.comfortable')}</span>
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setColMenuOpen((v) => !v)}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
          >
            <Columns3 className="h-3.5 w-3.5" />
            <span>
              {t('results.columnsVisibility')} ({visibleColumns.length}/{columns.length})
            </span>
          </button>

          {colMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-20"
                onClick={() => setColMenuOpen(false)}
              />
              <div className="absolute right-0 top-full z-30 mt-1 max-h-64 w-56 overflow-y-auto rounded-xl border border-line bg-surface-elevated p-2 shadow-card">
                <div className="mb-1.5 flex items-center justify-between px-1 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setHiddenCols([])}
                    className="font-medium text-brand hover:underline"
                  >
                    {t('common.selectAll')}
                  </button>
                </div>
                {columns.map((col) => {
                  const visible = !hiddenCols.includes(col);
                  return (
                    <label
                      key={col}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs text-ink hover:bg-surface-hover"
                    >
                      <input
                        type="checkbox"
                        checked={visible}
                        onChange={() => toggleColumnVisibility(col)}
                        className="h-3.5 w-3.5 rounded accent-[var(--brand-primary)]"
                      />
                      <span className="truncate font-mono">{col}</span>
                    </label>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Scrollable Table */}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-surface-muted/95 backdrop-blur-sm">
            <tr>
              <th className="w-12 border-b border-r border-line px-2.5 py-2 text-center font-mono text-[11px] font-medium text-ink-muted">
                #
              </th>
              {visibleColumns.map((col) => {
                const isSorted = sort.column === col && sort.direction !== null;
                return (
                  <th
                    key={col}
                    onClick={() => cycleSort(col)}
                    className="cursor-pointer select-none whitespace-nowrap border-b border-r border-line px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono">{col}</span>
                      {isSorted ? (
                        sort.direction === 'asc' ? (
                          <ArrowUp className="h-3.5 w-3.5 shrink-0 text-brand" />
                        ) : (
                          <ArrowDown className="h-3.5 w-3.5 shrink-0 text-brand" />
                        )
                      ) : (
                        <ArrowUpDown className="h-3 w-3 shrink-0 text-ink-muted/60" />
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row, idx) => {
              const globalIndex = (page - 1) * pageSize + idx;
              return (
                <tr
                  key={globalIndex}
                  className="border-b border-line/70 transition-colors odd:bg-surface even:bg-surface-muted/25 hover:bg-brand-soft/60"
                >
                  <td
                    className={`border-r border-line/60 px-2.5 text-center font-mono text-[11px] text-ink-muted ${
                      compact ? 'py-1' : 'py-2'
                    }`}
                  >
                    {globalIndex}
                  </td>
                  {visibleColumns.map((col) => {
                    const val = row[col];
                    const isNull = val === null || val === undefined;
                    return (
                      <td
                        key={col}
                        onClick={() => setDetailCell({ column: col, value: val })}
                        title={isNull ? 'NULL' : String(val)}
                        className={`max-w-[300px] cursor-pointer truncate border-r border-line/60 px-3 font-mono text-xs ${
                          compact ? 'py-1' : 'py-2'
                        } ${isNull ? 'italic text-ink-muted' : 'text-ink'}`}
                      >
                        {isNull ? 'NULL' : String(val)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-4 py-2 text-xs">
        <div className="flex items-center gap-2 text-ink-secondary">
          <span>{t('results.rowsPerPage')}</span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="rounded-lg border border-line bg-surface-muted px-2 py-1 text-xs text-ink focus:border-brand focus:outline-none"
          >
            {[20, 50, 100, 200, 500].map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>
          <span className="ml-2 text-ink-muted">
            {t('results.pageOf', { page, total: totalPages })}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage(1)}
            className="rounded-lg border border-line bg-surface p-1.5 text-ink-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            <ChevronsLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-lg border border-line bg-surface p-1.5 text-ink-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 flex items-center gap-1">
            <input
              type="number"
              min={1}
              max={totalPages}
              value={jumpValue}
              onChange={(e) => setJumpValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleJump();
              }}
              className="w-14 rounded-lg border border-line bg-surface-muted px-2 py-1 text-center font-mono text-xs text-ink focus:border-brand focus:outline-none"
            />
            <button
              type="button"
              onClick={handleJump}
              className="rounded-lg bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand hover:brightness-95"
            >
              {t('results.jump')}
            </button>
          </div>

          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-line bg-surface p-1.5 text-ink-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage(totalPages)}
            className="rounded-lg border border-line bg-surface p-1.5 text-ink-secondary hover:bg-surface-hover disabled:opacity-40"
          >
            <ChevronsRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <CellDetailModal
        open={Boolean(detailCell)}
        column={detailCell?.column || ''}
        value={detailCell?.value}
        onClose={() => setDetailCell(null)}
      />
    </div>
  );
}
