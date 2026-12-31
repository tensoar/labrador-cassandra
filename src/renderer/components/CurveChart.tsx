import { useEffect, useMemo, useState } from 'react';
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
import { Activity, Check, SlidersHorizontal } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import {
  computeSeriesStats,
  detectNumericColumns,
  formatNumberCompact,
  toNumericValue,
  type DataRow,
} from '../utils/dataUtils';
import { CHART_SERIES_COLORS } from '../utils/theme';

interface CurveChartProps {
  columns: string[];
  rows: DataRow[];
}

export function CurveChart({ columns, rows }: CurveChartProps) {
  const { t } = useI18n();
  const themeMode = useAppStore((s) => s.settings.themeMode);

  // X-axis column: null means UNCHECKED => use element index (0, 1, 2...)
  const [xAxisColumn, setXAxisColumn] = useState<string | null>(null);
  // Y-axis columns: multi-select array
  const [yAxisColumns, setYAxisColumns] = useState<string[]>([]);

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

  // Reset & smartly pre-select first 1-2 numeric columns when result schema changes
  useEffect(() => {
    setYAxisColumns((prev) => {
      const stillValid = prev.filter((c) => numericColumns.includes(c));
      if (stillValid.length > 0) return stillValid;
      return numericColumns.slice(0, Math.min(2, numericColumns.length));
    });
    setXAxisColumn((prev) => (prev && columns.includes(prev) ? prev : null));
  }, [columns, numericColumns]);

  const toggleXAxis = (col: string) => {
    setXAxisColumn((prev) => (prev === col ? null : col));
  };

  const toggleYAxis = (col: string) => {
    setYAxisColumns((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  const chartData = useMemo(() => {
    return rows.map((row, idx) => {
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
        point[yCol] = toNumericValue(row[yCol]);
      }
      return point;
    });
  }, [rows, xAxisColumn, yAxisColumns]);

  const seriesStats = useMemo(() => {
    return yAxisColumns
      .map((col, idx) => {
        const stats = computeSeriesStats(rows, col);
        if (!stats) return null;
        return {
          ...stats,
          color: CHART_SERIES_COLORS[idx % CHART_SERIES_COLORS.length],
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);
  }, [rows, yAxisColumns]);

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
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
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
          <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-line bg-surface p-1.5">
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

        {/* Y-Axis Multi-Select Checkboxes */}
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

          <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-line bg-surface p-1.5">
            {columns.map((col) => {
              const isNum = numericColumns.includes(col);
              const selectedIdx = yAxisColumns.indexOf(col);
              const checked = selectedIdx !== -1;
              const color = checked
                ? CHART_SERIES_COLORS[selectedIdx % CHART_SERIES_COLORS.length]
                : undefined;

              return (
                <button
                  key={col}
                  type="button"
                  onClick={() => toggleYAxis(col)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-xs transition-colors ${
                    checked
                      ? 'bg-brand-soft/80 font-medium text-ink'
                      : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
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
                  </span>
                  {!isNum && (
                    <span className="shrink-0 rounded bg-surface-muted px-1 py-0.5 text-[9px] text-ink-muted">
                      {t('chart.nonNumericTag')}
                    </span>
                  )}
                </button>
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
      <div className="flex min-h-[320px] min-w-0 flex-1 flex-col p-4">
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
            {seriesStats.length > 0 && (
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
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Chart Canvas */}
            <div className="min-h-[260px] flex-1 rounded-2xl border border-line bg-surface p-3 shadow-soft">
              <ResponsiveContainer width="100%" height="100%">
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
          </>
        )}
      </div>
    </div>
  );
}
