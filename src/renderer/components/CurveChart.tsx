import { useEffect, useMemo, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { sql } from '@codemirror/lang-sql';
import { oneDark } from '@codemirror/theme-one-dark';
import {
  Area,
  AreaChart,
  Brush,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Filter,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import {
  detectNumericColumns,
  formatNumberCompact,
  toNumericValue,
  type DataRow,
} from '../utils/dataUtils';
import {
  createJsFilterCompletion,
  formatJsFunctionBody,
  jsFilterDialect,
  validateFilterFunction,
} from '../utils/jsFilterUtils';
import { CHART_SERIES_COLORS } from '../utils/theme';

interface CurveChartProps {
  columns: string[];
  rows: DataRow[];
}

type SeriesVisualOp =
  | '='
  | '!='
  | '>'
  | '<'
  | '>='
  | '<='
  | 'contains'
  | 'notEmpty';

interface SeriesCondition {
  column: string;
  operator: SeriesVisualOp;
  value: string;
}

interface SeriesFilterConfig {
  enabled: boolean;
  mode: 'visual' | 'function';
  conditions: SeriesCondition[];
  functionBody: string;
}

const DEFAULT_FUNCTION_TEMPLATE = `// 参数: value (当前 Y 轴值), row (整行对象), index (元素索引)
// 返回: 有效数值(number)；若返回 null / undefined / NaN 则过滤丢弃该点
const num = Number(value);
if (!Number.isFinite(num)) return null;
return num;`;

function createEmptyFilterConfig(defaultCol: string): SeriesFilterConfig {
  return {
    enabled: false,
    mode: 'visual',
    conditions: defaultCol
      ? [{ column: defaultCol, operator: 'notEmpty', value: '' }]
      : [],
    functionBody: DEFAULT_FUNCTION_TEMPLATE,
  };
}

function matchesVisualConditions(row: DataRow, conditions: SeriesCondition[]): boolean {
  for (const cond of conditions) {
    if (cond.operator !== 'notEmpty' && cond.value.trim() === '') {
      continue;
    }
    const rawVal = row[cond.column];
    const strVal = rawVal === null || rawVal === undefined ? '' : String(rawVal);
    const needle = cond.value.trim();

    switch (cond.operator) {
      case 'notEmpty':
        if (strVal.trim() === '') return false;
        break;
      case 'contains':
        if (!strVal.toLowerCase().includes(needle.toLowerCase())) return false;
        break;
      case '=': {
        const a = toNumericValue(rawVal);
        const b = toNumericValue(needle);
        if (a !== null && b !== null) {
          if (a !== b) return false;
        } else if (strVal.toLowerCase() !== needle.toLowerCase()) {
          return false;
        }
        break;
      }
      case '!=': {
        const a = toNumericValue(rawVal);
        const b = toNumericValue(needle);
        if (a !== null && b !== null) {
          if (a === b) return false;
        } else if (strVal.toLowerCase() === needle.toLowerCase()) {
          return false;
        }
        break;
      }
      case '>':
      case '>=':
      case '<':
      case '<=': {
        const a = toNumericValue(rawVal);
        const b = toNumericValue(needle);
        if (a === null || b === null) {
          if (cond.operator === '>' && !(strVal > needle)) return false;
          if (cond.operator === '>=' && !(strVal >= needle)) return false;
          if (cond.operator === '<' && !(strVal < needle)) return false;
          if (cond.operator === '<=' && !(strVal <= needle)) return false;
        } else {
          if (cond.operator === '>' && !(a > b)) return false;
          if (cond.operator === '>=' && !(a >= b)) return false;
          if (cond.operator === '<' && !(a < b)) return false;
          if (cond.operator === '<=' && !(a <= b)) return false;
        }
        break;
      }
      default:
        break;
    }
  }
  return true;
}

export function CurveChart({ columns, rows }: CurveChartProps) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh-CN';
  const themeMode = useAppStore((s) => s.settings.themeMode);

  // Default: NO X-axis selected (element index) and NO Y-axis columns selected
  const [xAxisColumn, setXAxisColumn] = useState<string | null>(null);
  const [yAxisColumns, setYAxisColumns] = useState<string[]>([]);
  const [seriesFilters, setSeriesFilters] = useState<Record<string, SeriesFilterConfig>>({});

  // Per-series filter editor modal state
  const [editingCol, setEditingCol] = useState<string | null>(null);
  const [draftFilter, setDraftFilter] = useState<SeriesFilterConfig | null>(null);
  const [fnCompileError, setFnCompileError] = useState<string | null>(null);

  const [chartType, setChartType] = useState<'line' | 'area'>('line');
  const [smooth, setSmooth] = useState(true);
  const [showDots, setShowDots] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showBrush, setShowBrush] = useState(true);
  const [dualAxis, setDualAxis] = useState(false);

  const numericColumns = useMemo(
    () => detectNumericColumns(rows, columns),
    [rows, columns]
  );

  // Reset selections only when the actual column list changes (avoid wiping on array identity changes)
  const columnsSignature = useMemo(() => columns.join('\u0000'), [columns]);
  useEffect(() => {
    setYAxisColumns([]);
    setXAxisColumn(null);
    setSeriesFilters({});
  }, [columnsSignature]);

  const toggleXAxis = (col: string) => {
    setXAxisColumn((prev) => (prev === col ? null : col));
  };

  const toggleYAxis = (col: string) => {
    setYAxisColumns((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  const openFilterModal = (col: string) => {
    const existing = seriesFilters[col] || createEmptyFilterConfig(columns[0] || col);
    setEditingCol(col);
    setDraftFilter(JSON.parse(JSON.stringify(existing)) as SeriesFilterConfig);
    setFnCompileError(null);
  };

  const closeFilterModal = () => {
    setEditingCol(null);
    setDraftFilter(null);
    setFnCompileError(null);
  };

  const saveSeriesFilter = () => {
    if (!editingCol || !draftFilter) return;

    if (draftFilter.enabled && draftFilter.mode === 'function') {
      try {
        // Validate syntax before saving
        // eslint-disable-next-line no-new-func
        new Function('value', 'row', 'index', draftFilter.functionBody);
      } catch (err) {
        setFnCompileError(err instanceof Error ? err.message : String(err));
        return;
      }
    }

    setSeriesFilters((prev) => ({ ...prev, [editingCol]: draftFilter }));
    if (!yAxisColumns.includes(editingCol)) {
      setYAxisColumns((prev) => [...prev, editingCol]);
    }
    closeFilterModal();
  };

  const clearSeriesFilter = () => {
    if (!editingCol) return;
    setSeriesFilters((prev) => {
      const next = { ...prev };
      delete next[editingCol];
      return next;
    });
    closeFilterModal();
  };

  // Live validation & CodeMirror extensions for the function editor modal
  const fnValidation = useMemo(() => {
    if (!draftFilter || draftFilter.mode !== 'function') return null;
    return validateFilterFunction(draftFilter.functionBody, isZh);
  }, [draftFilter?.mode, draftFilter?.functionBody, isZh]);

  const fnEditorExtensions = useMemo(() => {
    const completion = jsFilterDialect.language.data.of({
      autocomplete: createJsFilterCompletion(columns),
    });
    return [
      sql({
        dialect: jsFilterDialect,
        upperCaseKeywords: false,
      }),
      completion,
    ];
  }, [columns]);

  // Pre-compile active function filters once per change
  const compiledFunctions = useMemo(() => {
    const map: Record<
      string,
      ((value: unknown, row: DataRow, index: number) => unknown) | null
    > = {};
    for (const col of yAxisColumns) {
      const cfg = seriesFilters[col];
      if (cfg?.enabled && cfg.mode === 'function') {
        try {
          // eslint-disable-next-line no-new-func
          map[col] = new Function('value', 'row', 'index', cfg.functionBody) as (
            value: unknown,
            row: DataRow,
            index: number
          ) => unknown;
        } catch {
          map[col] = null;
        }
      }
    }
    return map;
  }, [yAxisColumns, seriesFilters]);

  const { chartData, seriesStats } = useMemo(() => {
    const statAccum: Record<
      string,
      { min: number; max: number; sum: number; count: number; latest: number; dropped: number }
    > = {};
    for (const col of yAxisColumns) {
      statAccum[col] = {
        min: Infinity,
        max: -Infinity,
        sum: 0,
        count: 0,
        latest: 0,
        dropped: 0,
      };
    }

    const data = rows.map((row, idx) => {
      const point: Record<string, string | number | null> = {
        __index: idx,
        __x:
          xAxisColumn === null
            ? idx
            : row[xAxisColumn] === null || row[xAxisColumn] === undefined
            ? String(idx)
            : String(row[xAxisColumn]),
      };

      for (const yCol of yAxisColumns) {
        const cfg = seriesFilters[yCol];
        let val: number | null = null;

        if (cfg?.enabled && cfg.mode === 'visual') {
          if (matchesVisualConditions(row, cfg.conditions)) {
            val = toNumericValue(row[yCol]);
          } else {
            val = null;
          }
        } else if (cfg?.enabled && cfg.mode === 'function') {
          const fn = compiledFunctions[yCol];
          if (fn) {
            try {
              const out = fn(row[yCol], row, idx);
              if (out === null || out === undefined) {
                val = null;
              } else {
                const n = Number(out);
                val = Number.isFinite(n) ? n : null;
              }
            } catch {
              val = null;
            }
          }
        } else {
          val = toNumericValue(row[yCol]);
        }

        point[yCol] = val;
        const acc = statAccum[yCol];
        if (val !== null) {
          if (val < acc.min) acc.min = val;
          if (val > acc.max) acc.max = val;
          acc.sum += val;
          acc.count += 1;
          acc.latest = val;
        } else {
          acc.dropped += 1;
        }
      }

      return point;
    });

    const stats = yAxisColumns.map((col, idx) => {
      const acc = statAccum[col];
      return {
        column: col,
        color: CHART_SERIES_COLORS[idx % CHART_SERIES_COLORS.length],
        count: acc.count,
        dropped: acc.dropped,
        min: acc.count > 0 ? acc.min : NaN,
        max: acc.count > 0 ? acc.max : NaN,
        avg: acc.count > 0 ? acc.sum / acc.count : NaN,
        latest: acc.count > 0 ? acc.latest : NaN,
        hasFilter: Boolean(seriesFilters[col]?.enabled),
        filterMode: seriesFilters[col]?.mode,
      };
    });

    return { chartData: data, seriesStats: stats };
  }, [rows, xAxisColumn, yAxisColumns, seriesFilters, compiledFunctions]);

  const isDark = themeMode === 'dark';
  const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.16)';
  const axisTextColor = isDark ? '#94a3b8' : '#475569';
  const tooltipBg = isDark ? '#17212d' : '#ffffff';
  const tooltipBorder = isDark ? '#334155' : '#e2e8f0';

  if (rows.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-10 text-sm text-ink-muted">
        {t('chart.emptyData')}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden lg:flex-row">
      {/* Left Configuration Panel */}
      <div className="flex w-full shrink-0 flex-col gap-4 overflow-y-auto border-b border-line bg-surface-muted/25 p-4 lg:w-72 lg:border-b-0 lg:border-r">
        {/* X-Axis Checkbox Selector (Optional -> defaults to element index) */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-ink">
              {t('chart.xAxisLabel')}
            </span>
            {xAxisColumn !== null && (
              <button
                type="button"
                onClick={() => setXAxisColumn(null)}
                className="text-[11px] font-medium text-brand hover:underline"
              >
                {t('common.reset')}
              </button>
            )}
          </div>
          <div className="mb-2 rounded-lg border border-dashed border-brand-border bg-brand-soft/60 px-2.5 py-1.5 text-[11px] text-brand">
            {xAxisColumn === null
              ? t('chart.useIndex')
              : `${t('chart.xAxisLabel')}: ${xAxisColumn}`}
          </div>
          <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-line bg-surface p-1.5">
            {columns.map((col) => {
              const checked = xAxisColumn === col;
              return (
                <button
                  key={col}
                  type="button"
                  onClick={() => toggleXAxis(col)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs transition-colors ${
                    checked
                      ? 'bg-brand-soft font-medium text-brand'
                      : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                  }`}
                >
                  <span
                    className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                      checked
                        ? 'border-brand bg-brand text-white'
                        : 'border-line-strong bg-surface'
                    }`}
                  >
                    {checked && <Check className="h-2.5 w-2.5" />}
                  </span>
                  <span className="truncate font-mono">{col}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Y-Axis Multi-Select Checkboxes with Per-Field Filter Button */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">
              {t('chart.yAxisLabel')}
            </span>
            <div className="flex items-center gap-2 text-[10px]">
              {numericColumns.length > 0 && (
                <button
                  type="button"
                  onClick={() => setYAxisColumns(numericColumns)}
                  className="font-medium text-brand hover:underline"
                >
                  {t('chart.selectAllNumeric')}
                </button>
              )}
              {yAxisColumns.length > 0 && (
                <button
                  type="button"
                  onClick={() => setYAxisColumns([])}
                  className="text-ink-muted hover:text-rose-500"
                >
                  {t('common.clear')}
                </button>
              )}
            </div>
          </div>

          <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-line bg-surface p-1.5">
            {columns.map((col) => {
              const isNum = numericColumns.includes(col);
              const selectedIdx = yAxisColumns.indexOf(col);
              const checked = selectedIdx !== -1;
              const filterCfg = seriesFilters[col];
              const hasActiveFilter = Boolean(filterCfg?.enabled);
              const color = checked
                ? CHART_SERIES_COLORS[selectedIdx % CHART_SERIES_COLORS.length]
                : undefined;

              return (
                <div
                  key={col}
                  className={`flex items-center justify-between gap-1 rounded-lg px-1.5 py-1 transition-colors ${
                    checked
                      ? 'bg-brand-soft/80 text-ink'
                      : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleYAxis(col)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs"
                  >
                    <span
                      className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border transition-colors"
                      style={
                        checked
                          ? { backgroundColor: color, borderColor: color, color: '#fff' }
                          : { borderColor: 'var(--border-strong)' }
                      }
                    >
                      {checked && <Check className="h-2.5 w-2.5" />}
                    </span>
                    <span className="truncate font-mono">{col}</span>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    {!isNum && !hasActiveFilter && (
                      <span className="rounded bg-surface-muted px-1 py-0.5 text-[9px] text-ink-muted">
                        {t('chart.nonNumericTag')}
                      </span>
                    )}
                    {hasActiveFilter && (
                      <span className="rounded bg-brand px-1 py-0.5 text-[9px] font-medium text-white">
                        {filterCfg?.mode === 'function' ? 'fn' : t('chart.filteredTag')}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => openFilterModal(col)}
                      title={t('chart.seriesFilterBtn')}
                      className={`rounded p-1 transition-colors ${
                        hasActiveFilter
                          ? 'bg-brand-soft text-brand'
                          : 'text-ink-muted hover:bg-surface hover:text-brand'
                      }`}
                    >
                      <Filter className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {numericColumns.length === 0 && (
            <p className="mt-1.5 text-[11px] text-amber-600 dark:text-amber-400">
              {t('chart.numericOnlyHint')}
            </p>
          )}
        </div>

        {/* Chart Display Options */}
        <div className="space-y-3 rounded-xl border border-line bg-surface p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-secondary">
            <SlidersHorizontal className="h-3.5 w-3.5 text-brand" />
            <span>{t('chart.options')}</span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {(['line', 'area'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setChartType(type)}
                className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                  chartType === type
                    ? 'bg-brand text-white'
                    : 'bg-surface-muted text-ink-secondary hover:text-ink'
                }`}
              >
                {type === 'line' ? t('chart.line') : t('chart.area')}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setSmooth(true)}
              className={`rounded-lg py-1 text-[11px] font-medium transition-colors ${
                smooth
                  ? 'bg-brand-soft text-brand ring-1 ring-brand-border'
                  : 'bg-surface-muted text-ink-secondary'
              }`}
            >
              {t('chart.smooth')}
            </button>
            <button
              type="button"
              onClick={() => setSmooth(false)}
              className={`rounded-lg py-1 text-[11px] font-medium transition-colors ${
                !smooth
                  ? 'bg-brand-soft text-brand ring-1 ring-brand-border'
                  : 'bg-surface-muted text-ink-secondary'
              }`}
            >
              {t('chart.linear')}
            </button>
          </div>

          <div className="space-y-1.5 pt-0.5 text-xs text-ink-secondary">
            {[
              { label: t('chart.showDots'), checked: showDots, set: setShowDots },
              { label: t('chart.showGrid'), checked: showGrid, set: setShowGrid },
              { label: t('chart.showBrush'), checked: showBrush, set: setShowBrush },
              { label: t('chart.dualAxis'), checked: dualAxis, set: setDualAxis },
            ].map((opt) => (
              <label
                key={opt.label}
                className="flex cursor-pointer items-center justify-between"
              >
                <span>{opt.label}</span>
                <input
                  type="checkbox"
                  checked={opt.checked}
                  onChange={(e) => opt.set(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-[var(--brand-primary)]"
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Right Responsive Chart Area */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto p-4">
        {yAxisColumns.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-line p-8 text-center">
            <Activity className="mb-3 h-9 w-9 text-ink-muted/60" />
            <p className="text-sm font-medium text-ink-secondary">
              {t('chart.selectYHint')}
            </p>
          </div>
        ) : (
          <>
            {/* Series Stats Strip */}
            <div className="mb-3 flex shrink-0 gap-2.5 overflow-x-auto pb-1">
              {seriesStats.map((st) => (
                <div
                  key={st.column}
                  className="flex shrink-0 flex-col rounded-xl border border-line bg-surface px-3 py-2 shadow-soft"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: st.color }}
                    />
                    <span className="font-mono">{st.column}</span>
                    {st.hasFilter && (
                      <span className="rounded bg-brand-soft px-1 text-[9px] font-medium text-brand">
                        {st.filterMode === 'function' ? 'fn' : t('chart.filteredTag')}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-[10px] text-ink-muted">
                    <span>
                      {t('chart.statsMin')}:{' '}
                      <strong className="font-mono text-ink-secondary">
                        {formatNumberCompact(st.min)}
                      </strong>
                    </span>
                    <span>
                      {t('chart.statsAvg')}:{' '}
                      <strong className="font-mono text-ink-secondary">
                        {formatNumberCompact(st.avg)}
                      </strong>
                    </span>
                    <span>
                      {t('chart.statsMax')}:{' '}
                      <strong className="font-mono text-ink-secondary">
                        {formatNumberCompact(st.max)}
                      </strong>
                    </span>
                    <span>
                      {t('chart.pointsCount')}:{' '}
                      <strong className="font-mono text-ink-secondary">
                        {st.count}
                      </strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Chart Canvas (absolute inner box guarantees non-zero height for Recharts in flex layouts) */}
            <div className="relative min-h-[280px] w-full flex-1 overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
              <div className="absolute inset-3">
                <ResponsiveContainer width="100%" height="100%" minWidth={120} minHeight={220}>
                {chartType === 'area' ? (
                  <AreaChart
                    data={chartData}
                    margin={{ top: 10, right: 20, left: 6, bottom: 10 }}
                  >
                    <defs>
                      {yAxisColumns.map((col, idx) => {
                        const color =
                          CHART_SERIES_COLORS[idx % CHART_SERIES_COLORS.length];
                        const gradId = `labrador-area-${idx}`;
                        return (
                          <linearGradient key={col} id={gradId} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={color} stopOpacity={0.35} />
                            <stop offset="95%" stopColor={color} stopOpacity={0.02} />
                          </linearGradient>
                        );
                      })}
                    </defs>
                    {showGrid && (
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    )}
                    <XAxis
                      dataKey="__x"
                      tick={{ fontSize: 11, fill: axisTextColor }}
                      stroke={gridColor}
                      minTickGap={24}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fontSize: 11, fill: axisTextColor }}
                      stroke={gridColor}
                      width={52}
                    />
                    {dualAxis && yAxisColumns.length > 1 && (
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        tick={{ fontSize: 11, fill: axisTextColor }}
                        stroke={gridColor}
                        width={52}
                      />
                    )}
                    <Tooltip
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        borderColor: tooltipBorder,
                        borderRadius: 12,
                        fontSize: 12,
                        boxShadow: '0 8px 24px -6px rgba(0,0,0,0.2)',
                      }}
                      labelFormatter={(label) =>
                        xAxisColumn === null
                          ? `${t('chart.indexLabel')}: ${label}`
                          : `${xAxisColumn}: ${label}`
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {yAxisColumns.map((col, idx) => {
                      const color = CHART_SERIES_COLORS[idx % CHART_SERIES_COLORS.length];
                      const axisId =
                        dualAxis && yAxisColumns.length > 1 && idx % 2 === 1
                          ? 'right'
                          : 'left';
                      return (
                        <Area
                          key={col}
                          yAxisId={axisId}
                          type={smooth ? 'monotone' : 'linear'}
                          dataKey={col}
                          stroke={color}
                          strokeWidth={2}
                          fill={`url(#labrador-area-${idx})`}
                          dot={showDots ? { r: 2.5 } : false}
                          activeDot={{ r: 5 }}
                          connectNulls
                          isAnimationActive={rows.length <= 500}
                        />
                      );
                    })}
                    {showBrush && rows.length > 10 && (
                      <Brush
                        dataKey="__x"
                        height={24}
                        stroke="var(--brand-primary)"
                        fill={isDark ? '#111821' : '#f1f5f9'}
                      />
                    )}
                  </AreaChart>
                ) : (
                  <LineChart
                    data={chartData}
                    margin={{ top: 10, right: 20, left: 6, bottom: 10 }}
                  >
                    {showGrid && (
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                    )}
                    <XAxis
                      dataKey="__x"
                      tick={{ fontSize: 11, fill: axisTextColor }}
                      stroke={gridColor}
                      minTickGap={24}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fontSize: 11, fill: axisTextColor }}
                      stroke={gridColor}
                      width={52}
                    />
                    {dualAxis && yAxisColumns.length > 1 && (
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        tick={{ fontSize: 11, fill: axisTextColor }}
                        stroke={gridColor}
                        width={52}
                      />
                    )}
                    <Tooltip
                      contentStyle={{
                        backgroundColor: tooltipBg,
                        borderColor: tooltipBorder,
                        borderRadius: 12,
                        fontSize: 12,
                        boxShadow: '0 8px 24px -6px rgba(0,0,0,0.2)',
                      }}
                      labelFormatter={(label) =>
                        xAxisColumn === null
                          ? `${t('chart.indexLabel')}: ${label}`
                          : `${xAxisColumn}: ${label}`
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {yAxisColumns.map((col, idx) => {
                      const color = CHART_SERIES_COLORS[idx % CHART_SERIES_COLORS.length];
                      const axisId =
                        dualAxis && yAxisColumns.length > 1 && idx % 2 === 1
                          ? 'right'
                          : 'left';
                      return (
                        <Line
                          key={col}
                          yAxisId={axisId}
                          type={smooth ? 'monotone' : 'linear'}
                          dataKey={col}
                          stroke={color}
                          strokeWidth={2}
                          dot={showDots ? { r: 2.5 } : false}
                          activeDot={{ r: 5 }}
                          connectNulls
                          isAnimationActive={rows.length <= 500}
                        />
                      );
                    })}
                    {showBrush && rows.length > 10 && (
                      <Brush
                        dataKey="__x"
                        height={24}
                        stroke="var(--brand-primary)"
                        fill={isDark ? '#111821' : '#f1f5f9'}
                      />
                    )}
                  </LineChart>
                )}
                </ResponsiveContainer>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Per-Y-Axis Filter & Transform Modal (Visual + Function modes) */}
      <AnimatePresence>
        {editingCol && draftFilter && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeFilterModal}
              className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.16 }}
              className="relative z-10 flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-card"
            >
              <div className="flex items-center justify-between border-b border-line px-6 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-ink">
                    {t('chart.filterModalTitle')}
                  </h3>
                  <p className="mt-0.5 font-mono text-xs text-brand">{editingCol}</p>
                </div>
                <button
                  type="button"
                  onClick={closeFilterModal}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                {/* Enable switch + Mode tabs */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={draftFilter.enabled}
                      onChange={(e) =>
                        setDraftFilter({ ...draftFilter, enabled: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[var(--brand-primary)]"
                    />
                    <span>{t('chart.enableSeriesFilter')}</span>
                  </label>

                  <div className="flex items-center rounded-xl border border-line bg-surface-muted p-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftFilter({ ...draftFilter, mode: 'visual', enabled: true })
                      }
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                        draftFilter.mode === 'visual'
                          ? 'bg-surface text-brand shadow-soft'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <Filter className="h-3.5 w-3.5" />
                      <span>{t('chart.filterModeVisual')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftFilter({ ...draftFilter, mode: 'function', enabled: true })
                      }
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                        draftFilter.mode === 'function'
                          ? 'bg-surface text-brand shadow-soft'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      <span>{t('chart.filterModeFunction')}</span>
                    </button>
                  </div>
                </div>

                {draftFilter.mode === 'visual' ? (
                  <div className="space-y-2.5 rounded-xl border border-line bg-surface-muted/40 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-ink-secondary">
                        {t('chart.visualConditionsHint')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftFilter({
                            ...draftFilter,
                            enabled: true,
                            conditions: [
                              ...draftFilter.conditions,
                              {
                                column: columns[0] || editingCol,
                                operator: '=',
                                value: '',
                              },
                            ],
                          })
                        }
                        className="flex items-center gap-1 rounded-lg bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-brand hover:brightness-95"
                      >
                        <Plus className="h-3 w-3" />
                        <span>{t('query.addCondition')}</span>
                      </button>
                    </div>

                    {draftFilter.conditions.length === 0 ? (
                      <p className="py-4 text-center text-xs text-ink-muted">
                        {t('chart.noConditionsYet')}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {draftFilter.conditions.map((cond, idx) => (
                          <div key={idx} className="flex flex-wrap items-center gap-2">
                            <select
                              value={cond.column}
                              onChange={(e) =>
                                setDraftFilter({
                                  ...draftFilter,
                                  conditions: draftFilter.conditions.map((c, i) =>
                                    i === idx ? { ...c, column: e.target.value } : c
                                  ),
                                })
                              }
                              className="rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                            >
                              {columns.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>

                            <select
                              value={cond.operator}
                              onChange={(e) =>
                                setDraftFilter({
                                  ...draftFilter,
                                  conditions: draftFilter.conditions.map((c, i) =>
                                    i === idx
                                      ? {
                                          ...c,
                                          operator: e.target.value as SeriesVisualOp,
                                        }
                                      : c
                                  ),
                                })
                              }
                              className="rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                            >
                              <option value="=">=</option>
                              <option value="!=">!=</option>
                              <option value=">">&gt;</option>
                              <option value=">=">&gt;=</option>
                              <option value="<">&lt;</option>
                              <option value="<=">&lt;=</option>
                              <option value="contains">{t('results.opContains')}</option>
                              <option value="notEmpty">{t('results.opNotEmpty')}</option>
                            </select>

                            {cond.operator !== 'notEmpty' && (
                              <input
                                type="text"
                                value={cond.value}
                                onChange={(e) =>
                                  setDraftFilter({
                                    ...draftFilter,
                                    conditions: draftFilter.conditions.map((c, i) =>
                                      i === idx ? { ...c, value: e.target.value } : c
                                    ),
                                  })
                                }
                                placeholder={t('common.search')}
                                className="min-w-[160px] flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                              />
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                setDraftFilter({
                                  ...draftFilter,
                                  conditions: draftFilter.conditions.filter(
                                    (_, i) => i !== idx
                                  ),
                                })
                              }
                              className="rounded-lg p-1.5 text-ink-muted hover:bg-rose-500/10 hover:text-rose-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px]">
                          function(value, row, index) {'{'}
                        </span>
                        {fnValidation && (
                          fnValidation.valid ? (
                            <span className="flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>{isZh ? '语法校验通过' : 'Syntax valid'}</span>
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-400">
                              <AlertTriangle className="h-3 w-3" />
                              <span>
                                {isZh
                                  ? `${fnValidation.errors.length} 个错误`
                                  : `${fnValidation.errors.length} error(s)`}
                              </span>
                            </span>
                          )
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftFilter({
                              ...draftFilter,
                              functionBody: formatJsFunctionBody(
                                draftFilter.functionBody
                              ),
                            })
                          }
                          className="flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-medium text-ink-secondary hover:border-brand-border hover:text-brand"
                        >
                          <Sparkles className="h-3 w-3 text-brand" />
                          <span>{t('query.format')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftFilter({
                              ...draftFilter,
                              functionBody: DEFAULT_FUNCTION_TEMPLATE,
                            })
                          }
                          className="text-[11px] font-medium text-brand hover:underline"
                        >
                          {t('chart.resetTemplate')}
                        </button>
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-xl border border-line bg-surface-muted font-mono text-xs focus-within:border-brand">
                      <CodeMirror
                        value={draftFilter.functionBody}
                        height="210px"
                        maxHeight="260px"
                        theme={isDark ? oneDark : 'light'}
                        extensions={fnEditorExtensions}
                        onChange={(val) => {
                          setFnCompileError(null);
                          setDraftFilter({
                            ...draftFilter,
                            enabled: true,
                            functionBody: val,
                          });
                        }}
                        basicSetup={{
                          lineNumbers: true,
                          highlightActiveLineGutter: true,
                          highlightActiveLine: true,
                          autocompletion: true,
                          bracketMatching: true,
                          closeBrackets: true,
                          indentOnInput: true,
                        }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-ink-secondary">{'}'}</span>
                      <span className="rounded bg-surface-muted px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                        {isZh
                          ? '支持关键字、Math./Number. 及 row.字段名补全（Ctrl+Space）'
                          : 'Autocomplete: keywords, Math./Number., row.<col> (Ctrl+Space)'}
                      </span>
                    </div>

                    <p className="text-[11px] text-ink-muted">
                      {t('chart.functionHint')}
                    </p>

                    {(fnCompileError || (fnValidation && fnValidation.errors.length > 0)) && (
                      <div className="space-y-1 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-xs text-rose-600 dark:text-rose-300">
                        {fnCompileError && (
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{fnCompileError}</span>
                          </div>
                        )}
                        {fnValidation?.errors.map((err, i) => (
                          <div key={i} className="flex items-start gap-2">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{err}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {fnValidation && fnValidation.warnings.length > 0 && (
                      <div className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                        {fnValidation.warnings.map((warn, i) => (
                          <div key={i} className="flex items-start gap-2">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{warn}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-line bg-surface-muted/40 px-6 py-3.5">
                <button
                  type="button"
                  onClick={clearSeriesFilter}
                  className="rounded-xl px-3 py-2 text-xs font-medium text-rose-500 hover:bg-rose-500/10"
                >
                  {t('common.clear')}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeFilterModal}
                    className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={
                      draftFilter.mode === 'function' &&
                      Boolean(fnValidation && !fnValidation.valid)
                    }
                    onClick={saveSeriesFilter}
                    className="btn-brand rounded-xl px-4 py-2 text-xs font-semibold shadow-soft disabled:opacity-50"
                  >
                    {t('common.save')}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
