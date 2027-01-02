import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Filter,
  LineChart,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type { QueryResult } from '../../shared/types';
import { useI18n } from '../i18n';
import {
  filterAndSortRows,
  type ColumnFilter,
  type ColumnFilterOperator,
  type SortState,
} from '../utils/dataUtils';
import {
  CurveChart,
  DEFAULT_CHART_CONFIG,
  type ChartConfigState,
} from './CurveChart';
import { DataTable } from './DataTable';
import { ExportModal } from './modals/ExportModal';

function extractQueryTable(query?: string): string {
  if (!query) return '';
  const cleaned = query
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--.*$/gm, ' ');
  const match = cleaned.match(
    /\bFROM\s+("?[a-zA-Z0-9_]+"?(?:\s*\.\s*"?[a-zA-Z0-9_]+"?)?)/i
  );
  return match ? match[1].replace(/["\s]/g, '').toLowerCase() : '';
}

interface ResultsPanelProps {
  result: QueryResult | null;
  error: string | null;
  executing: boolean;
}

export function ResultsPanel({ result, error, executing }: ResultsPanelProps) {
  const { t } = useI18n();
  const [viewMode, setViewMode] = useState<'table' | 'chart'>('table');
  const [globalSearch, setGlobalSearch] = useState('');
  const [columnFilters, setColumnFilters] = useState<ColumnFilter[]>([]);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [sort, setSort] = useState<SortState>({ column: null, direction: null });
  const [exportOpen, setExportOpen] = useState(false);
  const [chartConfig, setChartConfig] =
    useState<ChartConfigState>(DEFAULT_CHART_CONFIG);
  const chartSchemaSigRef = useRef<string | null>(null);

  // Reset per-query table filters when a brand-new query runs
  useEffect(() => {
    setGlobalSearch('');
    setColumnFilters([]);
    setSort({ column: null, direction: null });
  }, [result?.executedAt]);

  // Preserve curve config when switching tabs or re-running query on same table & columns;
  // reset only when the queried table or returned columns actually change.
  const chartSchemaSignature = useMemo(() => {
    if (!result || !result.isSelect) return null;
    const tableName = extractQueryTable(result.query);
    return `${tableName}::${result.columns.join('\u0000')}`;
  }, [result?.isSelect, result?.query, result?.columns]);

  useEffect(() => {
    if (chartSchemaSignature === null) return;
    if (
      chartSchemaSigRef.current !== null &&
      chartSchemaSigRef.current !== chartSchemaSignature
    ) {
      setChartConfig(DEFAULT_CHART_CONFIG);
    }
    chartSchemaSigRef.current = chartSchemaSignature;
  }, [chartSchemaSignature]);

  const columns = result?.columns || [];
  const rawRows = result?.rows || [];

  const filteredRows = useMemo(
    () => filterAndSortRows(rawRows, columns, globalSearch, columnFilters, sort),
    [rawRows, columns, globalSearch, columnFilters, sort]
  );

  const activeFilterCount =
    (globalSearch.trim() ? 1 : 0) +
    columnFilters.filter((f) => f.operator === 'notEmpty' || f.value.trim()).length;

  const addColumnFilter = () => {
    if (columns.length === 0) return;
    setColumnFilters((prev) => [
      ...prev,
      { column: columns[0], operator: 'contains', value: '' },
    ]);
    setFilterDrawerOpen(true);
  };

  const updateFilter = (index: number, patch: Partial<ColumnFilter>) => {
    setColumnFilters((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
  };

  const removeFilter = (index: number) => {
    setColumnFilters((prev) => prev.filter((_, i) => i !== index));
  };

  const clearAllFilters = () => {
    setGlobalSearch('');
    setColumnFilters([]);
    setFilterDrawerOpen(false);
  };

  if (executing) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-10 text-ink-secondary">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-soft border-t-brand" />
        <span className="text-xs font-medium">{t('query.executing')}</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-5">
        <div className="flex items-start gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-rose-700 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <h4 className="text-sm font-semibold">{t('query.executeError')}</h4>
            <pre className="mt-1.5 whitespace-pre-wrap break-all font-mono text-xs leading-relaxed">
              {error}
            </pre>
          </div>
        </div>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-10 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-muted text-ink-muted">
          <Table2 className="h-6 w-6" />
        </div>
        <h4 className="text-sm font-semibold text-ink-secondary">
          {t('query.noResultYet')}
        </h4>
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">
          {t('query.noResultHint')}
        </p>
      </div>
    );
  }

  if (!result.isSelect) {
    return (
      <div className="p-5">
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <h4 className="text-sm font-semibold">
              {t('results.statementSucceeded')}
            </h4>
            <p className="mt-1 text-xs">
              {t('query.executedSuccess', { duration: result.durationMs })}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      {/* Unified Results Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        {/* Left: View mode switcher + Row stats */}
        <div className="flex items-center gap-3">
          <div className="flex items-center rounded-xl border border-line bg-surface-muted p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                viewMode === 'table'
                  ? 'bg-surface text-brand shadow-soft'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              <span>{t('results.tableView')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                viewMode === 'chart'
                  ? 'bg-surface text-brand shadow-soft'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <LineChart className="h-3.5 w-3.5" />
              <span>{t('results.chartView')}</span>
            </button>
          </div>

          <div className="hidden items-center gap-2 text-xs text-ink-muted sm:flex">
            <span>
              {t('results.showingRows', {
                shown: filteredRows.length,
                total: rawRows.length,
              })}
            </span>
            <span>·</span>
            <span className="font-mono">{result.durationMs} ms</span>
            {activeFilterCount > 0 && (
              <span className="rounded-md bg-brand-soft px-1.5 py-0.5 text-[10px] font-medium text-brand">
                {t('results.filteredBadge')}
              </span>
            )}
          </div>
        </div>

        {/* Right: Search + Filter + Export */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder={t('results.globalSearch')}
              className="w-48 rounded-lg border border-line bg-surface-muted py-1.5 pl-8 pr-7 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none sm:w-56"
            />
            {globalSearch && (
              <button
                type="button"
                onClick={() => setGlobalSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              columnFilters.length === 0
                ? addColumnFilter()
                : setFilterDrawerOpen((v) => !v)
            }
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              columnFilters.length > 0 || filterDrawerOpen
                ? 'border-brand-border bg-brand-soft text-brand'
                : 'border-line bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>{t('results.columnFilter')}</span>
            {columnFilters.length > 0 && (
              <span className="rounded bg-brand px-1 text-[10px] text-white">
                {columnFilters.length}
              </span>
            )}
          </button>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="rounded-lg px-2 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-rose-500"
            >
              {t('results.clearFilters')}
            </button>
          )}

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="btn-brand flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold shadow-soft"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t('results.export')}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Multi-Column Filter Builder */}
      {filterDrawerOpen && (
        <div className="shrink-0 space-y-2 border-b border-line bg-surface-muted/40 px-4 py-2.5">
          {columnFilters.map((f, idx) => (
            <div key={idx} className="flex flex-wrap items-center gap-2">
              <select
                value={f.column}
                onChange={(e) => updateFilter(idx, { column: e.target.value })}
                className="rounded-lg border border-line bg-surface px-2.5 py-1 font-mono text-xs text-ink focus:border-brand focus:outline-none"
              >
                {columns.map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>

              <select
                value={f.operator}
                onChange={(e) =>
                  updateFilter(idx, {
                    operator: e.target.value as ColumnFilterOperator,
                  })
                }
                className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-ink focus:border-brand focus:outline-none"
              >
                <option value="contains">{t('results.opContains')}</option>
                <option value="equals">{t('results.opEquals')}</option>
                <option value="startsWith">{t('results.opStartsWith')}</option>
                <option value="gt">{t('results.opGt')}</option>
                <option value="lt">{t('results.opLt')}</option>
                <option value="notEmpty">{t('results.opNotEmpty')}</option>
              </select>

              {f.operator !== 'notEmpty' && (
                <input
                  type="text"
                  value={f.value}
                  onChange={(e) => updateFilter(idx, { value: e.target.value })}
                  placeholder={t('common.search')}
                  className="w-48 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
                />
              )}

              <button
                type="button"
                onClick={() => removeFilter(idx)}
                className="rounded-lg p-1 text-ink-muted hover:bg-rose-500/10 hover:text-rose-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}

          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={addColumnFilter}
              className="flex items-center gap-1 rounded-lg bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-brand hover:brightness-95"
            >
              <Plus className="h-3 w-3" />
              <span>{t('results.addColumnFilter')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area: Table or Responsive Curve Browser */}
      <div className="min-h-0 flex-1">
        {viewMode === 'table' ? (
          <DataTable
            columns={columns}
            rows={filteredRows}
            sort={sort}
            onSortChange={setSort}
          />
        ) : (
          <CurveChart
            columns={columns}
            rows={filteredRows}
            config={chartConfig}
            onConfigChange={setChartConfig}
          />
        )}
      </div>

      <ExportModal
        open={exportOpen}
        columns={columns}
        allRows={rawRows}
        filteredRows={filteredRows}
        onClose={() => setExportOpen(false)}
      />
    </div>
  );
}
