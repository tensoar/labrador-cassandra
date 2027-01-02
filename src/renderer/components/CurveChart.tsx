import { useEffect, useMemo, useRef, useState } from 'react';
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
  Copy,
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
  type CellValue,
  type DataRow,
} from '../utils/dataUtils';
import {
  createJsFilterCompletion,
  formatJsFunctionBody,
  jsFilterDialect,
  validateFilterFunction,
} from '../utils/jsFilterUtils';
import { CHART_SERIES_COLORS } from '../utils/theme';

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

interface YSeriesConfig {
  id: string;
  column: string;
  label: string;
  color: string;
  filter: SeriesFilterConfig;
}

type XAxisColumnKind = 'number' | 'date' | 'string';

export type XAxisPresetRule =
  | 'extractNumber'
  | 'toNumber'
  | 'dateMs'
  | 'stringLength'
  | 'rowIndex';

export interface XAxisTransformConfig {
  mode: 'preset' | 'function';
  preset: XAxisPresetRule;
  functionBody: string;
}

export interface ChartConfigState {
  xAxisColumn: string | null;
  xAxisTransform: XAxisTransformConfig | null;
  ySeriesList: YSeriesConfig[];
  chartType: 'line' | 'area';
  smooth: boolean;
  showDots: boolean;
  showGrid: boolean;
  showBrush: boolean;
  dualAxis: boolean;
}

export const DEFAULT_CHART_CONFIG: ChartConfigState = {
  xAxisColumn: null,
  xAxisTransform: null,
  ySeriesList: [],
  chartType: 'line',
  smooth: true,
  showDots: false,
  showGrid: true,
  showBrush: true,
  dualAxis: false,
};

interface CurveChartProps {
  columns: string[];
  rows: DataRow[];
  config?: ChartConfigState;
  onConfigChange?: (
    updater: ChartConfigState | ((prev: ChartConfigState) => ChartConfigState)
  ) => void;
}

const DEFAULT_FUNCTION_TEMPLATE = `// 参数: value (当前 Y 轴值), row (整行对象), index (元素索引)
// 返回: 有效数值(number)；若返回 null / undefined / NaN 则过滤丢弃该点
// 示例：
// if (row.device !== 'dev1') return null;
// const num = Number(value);
// return Number.isFinite(num) ? num : null;`;

const DEFAULT_EDITOR_HEIGHT = 285; // ~15 lines

function stripJsComments(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .trim();
}

interface ResizableEditorFrameProps {
  children: React.ReactNode;
}

function ResizableEditorFrame({ children }: ResizableEditorFrameProps) {
  const [size, setSize] = useState<{ width?: number; height: number }>({
    height: DEFAULT_EDITOR_HEIGHT,
  });
  const frameRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    startW: number;
    startH: number;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!dragging) return;

    const onMove = (e: MouseEvent) => {
      const st = dragRef.current;
      if (!st) return;
      const nextW = Math.max(260, Math.round(st.startW + (e.clientX - st.startX)));
      const nextH = Math.max(140, Math.min(720, Math.round(st.startH + (e.clientY - st.startY))));
      setSize({ width: nextW, height: nextH });
    };

    const onUp = () => {
      dragRef.current = null;
      setDragging(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'nwse-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging]);

  const startDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = frameRef.current?.getBoundingClientRect();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startW: rect?.width ?? 560,
      startH: rect?.height ?? DEFAULT_EDITOR_HEIGHT,
    };
    setDragging(true);
  };

  return (
    <div
      ref={frameRef}
      style={{
        height: size.height,
        width: size.width ? `${size.width}px` : '100%',
        maxWidth: '100%',
      }}
      className="relative overflow-hidden rounded-xl border border-line bg-surface-muted font-mono text-xs focus-within:border-brand"
    >
      <div className="h-full w-full overflow-hidden">{children}</div>
      <div
        onMouseDown={startDrag}
        title="拖拽调整编辑区宽高"
        className="absolute bottom-0 right-0 z-20 flex h-4 w-4 cursor-nwse-resize items-end justify-end p-0.5 text-ink-muted transition-colors hover:text-brand"
      >
        <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M10.5 3.5L3.5 10.5" />
          <path d="M10.5 7.5L7.5 10.5" />
        </svg>
      </div>
    </div>
  );
}

const DEFAULT_X_FUNCTION_TEMPLATE = `// 参数: value (当前 X 轴值), row (整行对象), index (元素索引)
// 必须返回有效数值(number)，例如时间戳(ms)或序号；返回 null 则跳过该行
const match = String(value ?? '').match(/-?\\d+(?:\\.\\d+)?/);
return match ? Number(match[0]) : null;`;

const DATE_PATTERN =
  /^\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:[T\s]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function parseDateMs(raw: unknown): number | null {
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || !DATE_PATTERN.test(s)) return null;
  const normalized = s.replace(' ', 'T');
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function classifyColumnKinds(
  columns: string[],
  rows: DataRow[]
): Record<string, XAxisColumnKind> {
  const result: Record<string, XAxisColumnKind> = {};
  const sample = rows.slice(0, 100);

  for (const col of columns) {
    let nonNull = 0;
    let numCount = 0;
    let dateCount = 0;

    for (const row of sample) {
      const val = row[col];
      if (val === null || val === undefined || String(val).trim() === '') {
        continue;
      }
      nonNull += 1;
      if (toNumericValue(val) !== null) {
        numCount += 1;
      } else if (parseDateMs(val) !== null) {
        dateCount += 1;
      }
    }

    if (nonNull > 0 && numCount / nonNull >= 0.8) {
      result[col] = 'number';
    } else if (nonNull > 0 && dateCount / nonNull >= 0.8) {
      result[col] = 'date';
    } else {
      result[col] = 'string';
    }
  }

  return result;
}

function applyXAxisPreset(
  preset: XAxisPresetRule,
  rawVal: CellValue,
  index: number
): number | null {
  switch (preset) {
    case 'toNumber':
      return toNumericValue(rawVal);
    case 'extractNumber': {
      if (rawVal === null || rawVal === undefined) return null;
      const m = String(rawVal).match(/-?\d+(?:\.\d+)?/);
      if (!m) return null;
      const n = Number(m[0]);
      return Number.isFinite(n) ? n : null;
    }
    case 'dateMs':
      return parseDateMs(rawVal) ?? (typeof rawVal === 'string' && Number.isFinite(Date.parse(rawVal)) ? Date.parse(rawVal) : null);
    case 'stringLength':
      return rawVal === null || rawVal === undefined ? null : String(rawVal).length;
    case 'rowIndex':
      return index;
    default:
      return null;
  }
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatXValue(value: number, isDateAxis: boolean, full = false): string {
  if (!Number.isFinite(value)) return '';
  if (!isDateAxis) return formatNumberCompact(value);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return formatNumberCompact(value);
  if (full) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(
      d.getHours()
    )}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(
    d.getHours()
  )}:${pad2(d.getMinutes())}`;
}

function createEmptyFilterConfig(enabled = true): SeriesFilterConfig {
  return {
    enabled,
    mode: 'visual',
    conditions: [],
    functionBody: DEFAULT_FUNCTION_TEMPLATE,
  };
}

function isSeriesFilterEffective(cfg: SeriesFilterConfig): boolean {
  if (!cfg.enabled) return false;
  if (cfg.mode === 'visual') {
    return cfg.conditions.some(
      (c) => c.operator === 'notEmpty' || c.value.trim() !== ''
    );
  }
  return stripJsComments(cfg.functionBody).length > 0;
}

function cloneFilterConfig(cfg: SeriesFilterConfig): SeriesFilterConfig {
  return JSON.parse(JSON.stringify(cfg)) as SeriesFilterConfig;
}

function createDefaultXTransform(): XAxisTransformConfig {
  return {
    mode: 'preset',
    preset: 'extractNumber',
    functionBody: DEFAULT_X_FUNCTION_TEMPLATE,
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

export function CurveChart({
  columns,
  rows,
  config,
  onConfigChange,
}: CurveChartProps) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh-CN';
  const themeMode = useAppStore((s) => s.settings.themeMode);

  const seriesSeqRef = useRef(1);
  const nextSeriesId = () => `y-series-${Date.now()}-${seriesSeqRef.current++}`;

  const [internalConfig, setInternalConfig] =
    useState<ChartConfigState>(DEFAULT_CHART_CONFIG);
  const activeConfig = config ?? internalConfig;
  const updateConfig = (
    updater: ChartConfigState | ((prev: ChartConfigState) => ChartConfigState)
  ) => {
    if (onConfigChange) {
      onConfigChange(updater);
    } else {
      setInternalConfig(updater);
    }
  };

  const {
    xAxisColumn,
    xAxisTransform,
    ySeriesList,
    chartType,
    smooth,
    showDots,
    showGrid,
    showBrush,
    dualAxis,
  } = activeConfig;

  const setXAxis = (col: string | null, transform: XAxisTransformConfig | null = null) => {
    updateConfig((prev) => ({
      ...prev,
      xAxisColumn: col,
      xAxisTransform: transform,
    }));
  };
  const setYSeriesList = (
    val: YSeriesConfig[] | ((prev: YSeriesConfig[]) => YSeriesConfig[])
  ) => {
    updateConfig((prev) => ({
      ...prev,
      ySeriesList: typeof val === 'function' ? val(prev.ySeriesList) : val,
    }));
  };
  const setChartType = (val: 'line' | 'area') =>
    updateConfig((prev) => ({ ...prev, chartType: val }));
  const setSmooth = (val: boolean) =>
    updateConfig((prev) => ({ ...prev, smooth: val }));
  const setShowDots = (val: boolean) =>
    updateConfig((prev) => ({ ...prev, showDots: val }));
  const setShowGrid = (val: boolean) =>
    updateConfig((prev) => ({ ...prev, showGrid: val }));
  const setShowBrush = (val: boolean) =>
    updateConfig((prev) => ({ ...prev, showBrush: val }));
  const setDualAxis = (val: boolean) =>
    updateConfig((prev) => ({ ...prev, dualAxis: val }));

  // Add / Edit Y-axis series modal state
  const [isNewSeries, setIsNewSeries] = useState(false);
  const [draftSeries, setDraftSeries] = useState<YSeriesConfig | null>(null);
  const [fnCompileError, setFnCompileError] = useState<string | null>(null);

  // X-axis transform modal state (required for string columns)
  const [editingXCol, setEditingXCol] = useState<string | null>(null);
  const [draftXTransform, setDraftXTransform] = useState<XAxisTransformConfig | null>(null);
  const [xFnCompileError, setXFnCompileError] = useState<string | null>(null);

  const numericColumns = useMemo(
    () => detectNumericColumns(rows, columns),
    [rows, columns]
  );

  const columnKinds = useMemo(
    () => classifyColumnKinds(columns, rows),
    [columns, rows]
  );

  // Close open editor modals when column list changes; when uncontrolled, also reset config
  const columnsSignature = useMemo(() => columns.join('\u0000'), [columns]);
  const prevColumnsSigRef = useRef(columnsSignature);
  useEffect(() => {
    if (prevColumnsSigRef.current === columnsSignature) return;
    prevColumnsSigRef.current = columnsSignature;
    setDraftSeries(null);
    setIsNewSeries(false);
    setFnCompileError(null);
    setEditingXCol(null);
    setDraftXTransform(null);
    setXFnCompileError(null);
    if (!config) {
      setInternalConfig(DEFAULT_CHART_CONFIG);
    }
  }, [columnsSignature, config]);

  const openXTransformModal = (col: string) => {
    const existing =
      xAxisColumn === col && xAxisTransform
        ? { ...xAxisTransform }
        : createDefaultXTransform();
    setEditingXCol(col);
    setDraftXTransform(existing);
    setXFnCompileError(null);
  };

  const closeXTransformModal = () => {
    setEditingXCol(null);
    setDraftXTransform(null);
    setXFnCompileError(null);
  };

  const saveXTransform = () => {
    if (!editingXCol || !draftXTransform) return;

    if (draftXTransform.mode === 'function') {
      try {
        // eslint-disable-next-line no-new-func
        new Function('value', 'row', 'index', draftXTransform.functionBody);
      } catch (err) {
        setXFnCompileError(err instanceof Error ? err.message : String(err));
        return;
      }
    }

    setXAxis(editingXCol, { ...draftXTransform });
    closeXTransformModal();
  };

  const handleXAxisClick = (col: string) => {
    if (xAxisColumn === col) {
      setXAxis(null, null);
      return;
    }
    const kind = columnKinds[col] || 'string';
    if (kind === 'string') {
      openXTransformModal(col);
      return;
    }
    setXAxis(col, null);
  };

  const getNextColor = (list: YSeriesConfig[]) =>
    CHART_SERIES_COLORS[list.length % CHART_SERIES_COLORS.length];

  const getDisplayName = (series: YSeriesConfig, list: YSeriesConfig[]) => {
    const trimmed = series.label.trim();
    if (trimmed) return trimmed;
    const sameCol = list.filter((s) => s.column === series.column);
    if (sameCol.length > 1) {
      const idx = sameCol.findIndex((s) => s.id === series.id);
      return `${series.column} #${idx + 1}`;
    }
    return series.column;
  };

  const openAddSeriesModal = () => {
    const defaultCol = numericColumns[0] || columns[0] || '';
    const newItem: YSeriesConfig = {
      id: nextSeriesId(),
      column: defaultCol,
      label: '',
      color: getNextColor(ySeriesList),
      filter: createEmptyFilterConfig(true),
    };
    setIsNewSeries(true);
    setDraftSeries(newItem);
    setFnCompileError(null);
  };

  const openEditSeriesModal = (series: YSeriesConfig) => {
    setIsNewSeries(false);
    setDraftSeries({
      ...series,
      filter: cloneFilterConfig(series.filter),
    });
    setFnCompileError(null);
  };

  const duplicateSeries = (series: YSeriesConfig) => {
    const copy: YSeriesConfig = {
      id: nextSeriesId(),
      column: series.column,
      label: '',
      color: getNextColor(ySeriesList),
      filter: cloneFilterConfig(series.filter),
    };
    setYSeriesList((prev) => [...prev, copy]);
    setIsNewSeries(false);
    setDraftSeries({
      ...copy,
      filter: cloneFilterConfig(copy.filter),
    });
    setFnCompileError(null);
  };

  const removeSeries = (id: string) => {
    setYSeriesList((prev) => prev.filter((s) => s.id !== id));
  };

  const addAllNumericSeries = () => {
    if (numericColumns.length === 0) return;
    setYSeriesList((prev) => {
      const next = [...prev];
      for (const col of numericColumns) {
        next.push({
          id: nextSeriesId(),
          column: col,
          label: '',
          color: CHART_SERIES_COLORS[next.length % CHART_SERIES_COLORS.length],
          filter: createEmptyFilterConfig(true),
        });
      }
      return next;
    });
  };

  const closeSeriesModal = () => {
    setDraftSeries(null);
    setIsNewSeries(false);
    setFnCompileError(null);
  };

  const saveDraftSeries = () => {
    if (!draftSeries || !draftSeries.column) return;

    if (isSeriesFilterEffective(draftSeries.filter) && draftSeries.filter.mode === 'function') {
      try {
        // eslint-disable-next-line no-new-func
        new Function('value', 'row', 'index', draftSeries.filter.functionBody);
      } catch (err) {
        setFnCompileError(err instanceof Error ? err.message : String(err));
        return;
      }
    }

    const cleaned: YSeriesConfig = {
      ...draftSeries,
      label: draftSeries.label.trim(),
    };

    setYSeriesList((prev) => {
      const exists = prev.some((s) => s.id === cleaned.id);
      if (exists) {
        return prev.map((s) => (s.id === cleaned.id ? cleaned : s));
      }
      return [...prev, cleaned];
    });
    closeSeriesModal();
  };

  const clearDraftFilter = () => {
    if (!draftSeries) return;
    setDraftSeries({
      ...draftSeries,
      filter: { ...createEmptyFilterConfig(draftSeries.filter.enabled), mode: draftSeries.filter.mode },
    });
    setFnCompileError(null);
  };

  // Live validation & CodeMirror extensions for function editors
  const fnValidation = useMemo(() => {
    if (
      !draftSeries ||
      draftSeries.filter.mode !== 'function' ||
      stripJsComments(draftSeries.filter.functionBody) === ''
    ) {
      return null;
    }
    return validateFilterFunction(draftSeries.filter.functionBody, isZh);
  }, [draftSeries?.filter.mode, draftSeries?.filter.functionBody, isZh]);

  const xFnValidation = useMemo(() => {
    if (!draftXTransform || draftXTransform.mode !== 'function') return null;
    return validateFilterFunction(draftXTransform.functionBody, isZh);
  }, [draftXTransform?.mode, draftXTransform?.functionBody, isZh]);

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

  // Pre-compile active Y-axis function filters
  const compiledFunctions = useMemo(() => {
    const map: Record<
      string,
      ((value: unknown, row: DataRow, index: number) => unknown) | null
    > = {};
    for (const s of ySeriesList) {
      if (isSeriesFilterEffective(s.filter) && s.filter.mode === 'function') {
        try {
          // eslint-disable-next-line no-new-func
          map[s.id] = new Function('value', 'row', 'index', s.filter.functionBody) as (
            value: unknown,
            row: DataRow,
            index: number
          ) => unknown;
        } catch {
          map[s.id] = null;
        }
      }
    }
    return map;
  }, [ySeriesList]);

  // Pre-compile active X-axis transform function
  const compiledXFunction = useMemo(() => {
    if (xAxisTransform?.mode !== 'function') return null;
    try {
      // eslint-disable-next-line no-new-func
      return new Function('value', 'row', 'index', xAxisTransform.functionBody) as (
        value: unknown,
        row: DataRow,
        index: number
      ) => unknown;
    } catch {
      return null;
    }
  }, [xAxisTransform]);

  const xAxisKind: XAxisColumnKind | null = xAxisColumn
    ? columnKinds[xAxisColumn] || 'string'
    : null;
  const isDateXAxis = Boolean(
    xAxisColumn &&
      (xAxisKind === 'date' ||
        (xAxisTransform?.mode === 'preset' && xAxisTransform.preset === 'dateMs'))
  );

  const { chartData, seriesStats } = useMemo(() => {
    const statAccum: Record<
      string,
      { min: number; max: number; sum: number; count: number; latest: number; dropped: number }
    > = {};
    for (const s of ySeriesList) {
      statAccum[s.id] = {
        min: Infinity,
        max: -Infinity,
        sum: 0,
        count: 0,
        latest: 0,
        dropped: 0,
      };
    }

    const computeXValue = (row: DataRow, idx: number): number | null => {
      if (xAxisColumn === null) return idx;
      const rawX = row[xAxisColumn];
      const kind = columnKinds[xAxisColumn] || 'string';

      if (xAxisTransform) {
        if (xAxisTransform.mode === 'preset') {
          return applyXAxisPreset(xAxisTransform.preset, rawX, idx);
        }
        if (compiledXFunction) {
          try {
            const out = compiledXFunction(rawX, row, idx);
            if (out === null || out === undefined) return null;
            const n = Number(out);
            return Number.isFinite(n) ? n : null;
          } catch {
            return null;
          }
        }
        return null;
      }

      if (kind === 'number') return toNumericValue(rawX);
      if (kind === 'date') return parseDateMs(rawX);
      return null;
    };

    const computeYValue = (
      s: YSeriesConfig,
      row: DataRow,
      idx: number
    ): number | null => {
      const cfg = s.filter;
      if (isSeriesFilterEffective(cfg) && cfg.mode === 'visual') {
        return matchesVisualConditions(row, cfg.conditions)
          ? toNumericValue(row[s.column])
          : null;
      }
      if (isSeriesFilterEffective(cfg) && cfg.mode === 'function') {
        const fn = compiledFunctions[s.id];
        if (!fn) return null;
        try {
          const out = fn(row[s.column], row, idx);
          if (out === null || out === undefined) return null;
          const n = Number(out);
          return Number.isFinite(n) ? n : null;
        } catch {
          return null;
        }
      }
      return toNumericValue(row[s.column]);
    };

    let data: Array<Record<string, number | null>>;

    if (xAxisColumn === null) {
      // Index mode: keep row order directly
      data = rows.map((row, idx) => {
        const point: Record<string, number | null> = { __x: idx };
        for (const s of ySeriesList) {
          const val = computeYValue(s, row, idx);
          point[s.id] = val;
          const acc = statAccum[s.id];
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
    } else {
      // Aligned X-axis mode: merge rows with the same numeric X into one point & sort ascending
      const alignedMap = new Map<number, Record<string, number | null>>();

      rows.forEach((row, idx) => {
        const xVal = computeXValue(row, idx);
        if (xVal === null) return;

        let point = alignedMap.get(xVal);
        if (!point) {
          point = { __x: xVal };
          for (const s of ySeriesList) {
            point[s.id] = null;
          }
          alignedMap.set(xVal, point);
        }

        for (const s of ySeriesList) {
          const val = computeYValue(s, row, idx);
          if (val !== null) {
            // Only write non-null values so interleaved device rows don't overwrite each other
            point[s.id] = val;
            const acc = statAccum[s.id];
            if (val < acc.min) acc.min = val;
            if (val > acc.max) acc.max = val;
            acc.sum += val;
            acc.count += 1;
            acc.latest = val;
          } else {
            statAccum[s.id].dropped += 1;
          }
        }
      });

      data = Array.from(alignedMap.values()).sort(
        (a, b) => (a.__x as number) - (b.__x as number)
      );
    }

    const stats = ySeriesList.map((s) => {
      const acc = statAccum[s.id];
      return {
        id: s.id,
        name: getDisplayName(s, ySeriesList),
        column: s.column,
        color: s.color,
        count: acc.count,
        dropped: acc.dropped,
        min: acc.count > 0 ? acc.min : NaN,
        max: acc.count > 0 ? acc.max : NaN,
        avg: acc.count > 0 ? acc.sum / acc.count : NaN,
        latest: acc.count > 0 ? acc.latest : NaN,
        hasFilter: isSeriesFilterEffective(s.filter),
        filterMode: s.filter.mode,
      };
    });

    return { chartData: data, seriesStats: stats };
  }, [
    rows,
    xAxisColumn,
    xAxisTransform,
    columnKinds,
    ySeriesList,
    compiledFunctions,
    compiledXFunction,
  ]);

  const isDark = themeMode === 'dark';
  const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.16)';
  const axisTextColor = isDark ? '#94a3b8' : '#475569';
  const tooltipBg = isDark ? '#17212d' : '#ffffff';
  const tooltipBorder = isDark ? '#334155' : '#e2e8f0';

  const getKindBadge = (kind: XAxisColumnKind) => {
    if (kind === 'number') return isZh ? '数值' : 'num';
    if (kind === 'date') return isZh ? '日期' : 'date';
    return isZh ? '需转换' : 'str';
  };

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
        {/* X-Axis Selector (Optional -> defaults to element index) */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-ink">
              {t('chart.xAxisLabel')}
            </span>
            {xAxisColumn !== null && (
              <button
                type="button"
                onClick={() => setXAxis(null, null)}
                className="text-[11px] font-medium text-brand hover:underline"
              >
                {t('common.reset')}
              </button>
            )}
          </div>
          <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-dashed border-brand-border bg-brand-soft/60 px-2.5 py-1.5 text-[11px] text-brand">
            <span className="truncate">
              {xAxisColumn === null
                ? t('chart.useIndex')
                : `${t('chart.xAxisLabel')}: ${xAxisColumn}`}
            </span>
            {xAxisColumn !== null && xAxisTransform && (
              <button
                type="button"
                onClick={() => openXTransformModal(xAxisColumn)}
                className="shrink-0 rounded bg-brand px-1.5 py-0.5 text-[9px] font-medium text-white"
              >
                {xAxisTransform.mode === 'function' ? 'fn' : isZh ? '转换' : 'rule'}
              </button>
            )}
          </div>
          <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-line bg-surface p-1.5">
            {columns.map((col) => {
              const checked = xAxisColumn === col;
              const kind = columnKinds[col] || 'string';
              return (
                <div
                  key={col}
                  className={`flex items-center justify-between gap-1 rounded-lg px-2 py-1 text-xs transition-colors ${
                    checked
                      ? 'bg-brand-soft font-medium text-brand'
                      : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleXAxisClick(col)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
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

                  <div className="flex shrink-0 items-center gap-1">
                    <span
                      className={`rounded px-1 py-0.5 text-[9px] ${
                        kind === 'string'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-surface-muted text-ink-muted'
                      }`}
                    >
                      {getKindBadge(kind)}
                    </span>
                    {kind === 'string' && (
                      <button
                        type="button"
                        onClick={() => openXTransformModal(col)}
                        title={isZh ? '配置 X 轴数值转换规则' : 'Configure X-axis transform'}
                        className="rounded p-0.5 text-ink-muted hover:bg-surface hover:text-brand"
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Dynamic Y-Axis Series List */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">
              {t('chart.yAxisLabel')}
              {ySeriesList.length > 0 && (
                <span className="ml-1 font-mono text-[10px] font-normal text-ink-muted">
                  ({ySeriesList.length})
                </span>
              )}
            </span>
            <div className="flex items-center gap-2 text-[10px]">
              {numericColumns.length > 0 && ySeriesList.length === 0 && (
                <button
                  type="button"
                  onClick={addAllNumericSeries}
                  className="font-medium text-brand hover:underline"
                >
                  {t('chart.selectAllNumeric')}
                </button>
              )}
              {ySeriesList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setYSeriesList([])}
                  className="text-ink-muted hover:text-rose-500"
                >
                  {t('common.clear')}
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={openAddSeriesModal}
            className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand-border bg-brand-soft/60 px-3 py-1.5 text-xs font-semibold text-brand transition-colors hover:bg-brand-soft"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{isZh ? '添加 Y 轴曲线' : 'Add Y-Axis Series'}</span>
          </button>

          <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-line bg-surface p-1.5">
            {ySeriesList.length === 0 ? (
              <p className="px-2 py-4 text-center text-[11px] text-ink-muted">
                {isZh
                  ? '点击上方按钮添加，同一字段可重复添加用于对比'
                  : 'Click above to add. Same column can be added multiple times.'}
              </p>
            ) : (
              ySeriesList.map((series) => {
                const displayName = getDisplayName(series, ySeriesList);
                const hasActiveFilter = isSeriesFilterEffective(series.filter);
                return (
                  <div
                    key={series.id}
                    className="flex items-center justify-between gap-1 rounded-lg border border-line/60 bg-surface-muted/40 px-2 py-1.5 transition-colors hover:border-brand-border/60"
                  >
                    <button
                      type="button"
                      onClick={() => openEditSeriesModal(series)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: series.color }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-xs font-medium text-ink">
                          {displayName}
                        </div>
                        {series.label.trim() && (
                          <div className="truncate font-mono text-[10px] text-ink-muted">
                            {series.column}
                          </div>
                        )}
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5">
                      {hasActiveFilter && (
                        <span className="mr-0.5 rounded bg-brand px-1 py-0.5 text-[9px] font-medium text-white">
                          {series.filter.mode === 'function' ? 'fn' : t('chart.filteredTag')}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => duplicateSeries(series)}
                        title={isZh ? '复制此 Y 轴' : 'Duplicate series'}
                        className="rounded p-1 text-ink-muted transition-colors hover:bg-surface hover:text-brand"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditSeriesModal(series)}
                        title={isZh ? '配置与过滤' : 'Configure & filter'}
                        className={`rounded p-1 transition-colors ${
                          hasActiveFilter
                            ? 'bg-brand-soft text-brand'
                            : 'text-ink-muted hover:bg-surface hover:text-brand'
                        }`}
                      >
                        <Filter className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSeries(series.id)}
                        title={t('common.delete')}
                        className="rounded p-1 text-ink-muted transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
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
        {ySeriesList.length === 0 ? (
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
                  key={st.id}
                  className="flex shrink-0 flex-col rounded-xl border border-line bg-surface px-3 py-2 shadow-soft"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: st.color }}
                    />
                    <span className="font-mono">{st.name}</span>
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

            {/* Chart Canvas */}
            <div className="relative min-h-[280px] w-full flex-1 overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
              <div className="absolute inset-3">
                <ResponsiveContainer width="100%" height="100%" minWidth={120} minHeight={220}>
                  {chartType === 'area' ? (
                    <AreaChart
                      data={chartData}
                      margin={{ top: 10, right: 20, left: 6, bottom: 10 }}
                    >
                      <defs>
                        {ySeriesList.map((s, idx) => {
                          const gradId = `labrador-area-${idx}`;
                          return (
                            <linearGradient key={s.id} id={gradId} x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor={s.color} stopOpacity={0.35} />
                              <stop offset="95%" stopColor={s.color} stopOpacity={0.02} />
                            </linearGradient>
                          );
                        })}
                      </defs>
                      {showGrid && (
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                      )}
                      <XAxis
                        dataKey="__x"
                        type="number"
                        domain={['dataMin', 'dataMax']}
                        tick={{ fontSize: 11, fill: axisTextColor }}
                        stroke={gridColor}
                        minTickGap={28}
                        tickFormatter={(v) => formatXValue(Number(v), isDateXAxis, false)}
                      />
                      <YAxis
                        yAxisId="left"
                        tick={{ fontSize: 11, fill: axisTextColor }}
                        stroke={gridColor}
                        width={52}
                      />
                      {dualAxis && ySeriesList.length > 1 && (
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
                        labelFormatter={(label) => {
                          const formatted = formatXValue(Number(label), isDateXAxis, true);
                          return xAxisColumn === null
                            ? `${t('chart.indexLabel')}: ${formatted}`
                            : `${xAxisColumn}: ${formatted}`;
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      {ySeriesList.map((s, idx) => {
                        const axisId =
                          dualAxis && ySeriesList.length > 1 && idx % 2 === 1
                            ? 'right'
                            : 'left';
                        return (
                          <Area
                            key={s.id}
                            yAxisId={axisId}
                            type={smooth ? 'monotone' : 'linear'}
                            dataKey={s.id}
                            name={getDisplayName(s, ySeriesList)}
                            stroke={s.color}
                            strokeWidth={2}
                            fill={`url(#labrador-area-${idx})`}
                            dot={showDots ? { r: 2.5 } : false}
                            activeDot={{ r: 5 }}
                            connectNulls
                            isAnimationActive={chartData.length <= 500}
                          />
                        );
                      })}
                      {showBrush && chartData.length > 10 && (
                        <Brush
                          dataKey="__x"
                          height={24}
                          stroke="var(--brand-primary)"
                          fill={isDark ? '#111821' : '#f1f5f9'}
                          tickFormatter={(v) => formatXValue(Number(v), isDateXAxis, false)}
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
                        type="number"
                        domain={['dataMin', 'dataMax']}
                        tick={{ fontSize: 11, fill: axisTextColor }}
                        stroke={gridColor}
                        minTickGap={28}
                        tickFormatter={(v) => formatXValue(Number(v), isDateXAxis, false)}
                      />
                      <YAxis
                        yAxisId="left"
                        tick={{ fontSize: 11, fill: axisTextColor }}
                        stroke={gridColor}
                        width={52}
                      />
                      {dualAxis && ySeriesList.length > 1 && (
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
                        labelFormatter={(label) => {
                          const formatted = formatXValue(Number(label), isDateXAxis, true);
                          return xAxisColumn === null
                            ? `${t('chart.indexLabel')}: ${formatted}`
                            : `${xAxisColumn}: ${formatted}`;
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      {ySeriesList.map((s, idx) => {
                        const axisId =
                          dualAxis && ySeriesList.length > 1 && idx % 2 === 1
                            ? 'right'
                            : 'left';
                        return (
                          <Line
                            key={s.id}
                            yAxisId={axisId}
                            type={smooth ? 'monotone' : 'linear'}
                            dataKey={s.id}
                            name={getDisplayName(s, ySeriesList)}
                            stroke={s.color}
                            strokeWidth={2}
                            dot={showDots ? { r: 2.5 } : false}
                            activeDot={{ r: 5 }}
                            connectNulls
                            isAnimationActive={chartData.length <= 500}
                          />
                        );
                      })}
                      {showBrush && chartData.length > 10 && (
                        <Brush
                          dataKey="__x"
                          height={24}
                          stroke="var(--brand-primary)"
                          fill={isDark ? '#111821' : '#f1f5f9'}
                          tickFormatter={(v) => formatXValue(Number(v), isDateXAxis, false)}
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

      {/* X-Axis String Transform Modal */}
      <AnimatePresence>
        {editingXCol && draftXTransform && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeXTransformModal}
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
                    {isZh ? 'X 轴数值转换配置' : 'X-Axis Value Transform'}
                  </h3>
                  <p className="mt-0.5 font-mono text-xs text-brand">
                    {editingXCol}
                    <span className="ml-2 font-sans text-[11px] text-ink-muted">
                      {isZh
                        ? '（字符串字段需转换为数值类型才能用于横坐标对齐）'
                        : '(String columns must return a number for X-axis alignment)'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeXTransformModal}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                <div className="flex items-center rounded-xl border border-line bg-surface-muted p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setDraftXTransform({ ...draftXTransform, mode: 'preset' })
                    }
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                      draftXTransform.mode === 'preset'
                        ? 'bg-surface text-brand shadow-soft'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>{isZh ? '内置转换规则' : 'Preset Rule'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftXTransform({ ...draftXTransform, mode: 'function' })
                    }
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                      draftXTransform.mode === 'function'
                        ? 'bg-surface text-brand shadow-soft'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    <span>{isZh ? '自定义函数' : 'Custom Function'}</span>
                  </button>
                </div>

                {draftXTransform.mode === 'preset' ? (
                  <div className="space-y-2 rounded-xl border border-line bg-surface-muted/40 p-4">
                    <label className="block text-xs font-medium text-ink-secondary">
                      {isZh ? '选择转换方式' : 'Select Transform Rule'}
                    </label>
                    <select
                      value={draftXTransform.preset}
                      onChange={(e) =>
                        setDraftXTransform({
                          ...draftXTransform,
                          preset: e.target.value as XAxisPresetRule,
                        })
                      }
                      className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                    >
                      <option value="extractNumber">
                        {isZh
                          ? '提取首个数字（如 "dev-12" → 12）'
                          : 'Extract first number (e.g. "dev-12" → 12)'}
                      </option>
                      <option value="toNumber">
                        {isZh ? '直接转为数字（Number）' : 'Parse as number (Number)'}
                      </option>
                      <option value="dateMs">
                        {isZh
                          ? '解析为日期时间戳（毫秒）'
                          : 'Parse as date timestamp (ms)'}
                      </option>
                      <option value="stringLength">
                        {isZh ? '取字符串长度' : 'String length'}
                      </option>
                      <option value="rowIndex">
                        {isZh ? '回退使用行索引' : 'Fallback to row index'}
                      </option>
                    </select>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px]">
                          function(value, row, index) {'{'}
                        </span>
                        {xFnValidation &&
                          (xFnValidation.valid ? (
                            <span className="flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>{isZh ? '语法校验通过' : 'Syntax valid'}</span>
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-400">
                              <AlertTriangle className="h-3 w-3" />
                              <span>
                                {isZh
                                  ? `${xFnValidation.errors.length} 个错误`
                                  : `${xFnValidation.errors.length} error(s)`}
                              </span>
                            </span>
                          ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftXTransform({
                            ...draftXTransform,
                            functionBody: formatJsFunctionBody(
                              draftXTransform.functionBody
                            ),
                          })
                        }
                        className="flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-medium text-ink-secondary hover:border-brand-border hover:text-brand"
                      >
                        <Sparkles className="h-3 w-3 text-brand" />
                        <span>{t('query.format')}</span>
                      </button>
                    </div>

                    <ResizableEditorFrame>
                      <CodeMirror
                        value={draftXTransform.functionBody}
                        height="100%"
                        style={{ height: '100%' }}
                        theme={isDark ? oneDark : 'light'}
                        extensions={fnEditorExtensions}
                        onChange={(val) => {
                          setXFnCompileError(null);
                          setDraftXTransform({
                            ...draftXTransform,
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
                    </ResizableEditorFrame>
                    <span className="block font-mono text-[11px] text-ink-secondary">
                      {'}'}
                    </span>

                    {(xFnCompileError ||
                      (xFnValidation && xFnValidation.errors.length > 0)) && (
                      <div className="space-y-1 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-xs text-rose-600 dark:text-rose-300">
                        {xFnCompileError && (
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{xFnCompileError}</span>
                          </div>
                        )}
                        {xFnValidation?.errors.map((err, i) => (
                          <div key={i} className="flex items-start gap-2">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{err}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-line bg-surface-muted/40 px-6 py-3.5">
                <button
                  type="button"
                  onClick={closeXTransformModal}
                  className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={
                    draftXTransform.mode === 'function' &&
                    Boolean(xFnValidation && !xFnValidation.valid)
                  }
                  onClick={saveXTransform}
                  className="btn-brand rounded-xl px-4 py-2 text-xs font-semibold shadow-soft disabled:opacity-50"
                >
                  {isZh ? '应用并设为 X 轴' : 'Apply as X-Axis'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add / Edit Y-Axis Series Modal */}
      <AnimatePresence>
        {draftSeries && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeSeriesModal}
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
                    {isNewSeries
                      ? isZh
                        ? '添加 Y 轴曲线'
                        : 'Add Y-Axis Series'
                      : isZh
                      ? '配置 Y 轴曲线'
                      : 'Configure Y-Axis Series'}
                  </h3>
                  <p className="mt-0.5 font-mono text-xs text-brand">
                    {draftSeries.label.trim() || draftSeries.column}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeSeriesModal}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface-muted/35 p-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-secondary">
                      {isZh ? '数据字段' : 'Column'}
                    </label>
                    <select
                      value={draftSeries.column}
                      onChange={(e) =>
                        setDraftSeries({ ...draftSeries, column: e.target.value })
                      }
                      className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                    >
                      {columns.map((c) => (
                        <option key={c} value={c}>
                          {c}
                          {!numericColumns.includes(c)
                            ? ` (${t('chart.nonNumericTag')})`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-secondary">
                      {isZh ? '曲线名称 / 别名（可选）' : 'Display Label (optional)'}
                    </label>
                    <input
                      type="text"
                      value={draftSeries.label}
                      onChange={(e) =>
                        setDraftSeries({ ...draftSeries, label: e.target.value })
                      }
                      placeholder={
                        isZh
                          ? `例如：设备1-${draftSeries.column}`
                          : `e.g. dev1-${draftSeries.column}`
                      }
                      className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                      {isZh ? '曲线颜色' : 'Series Color'}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {CHART_SERIES_COLORS.map((color) => {
                        const active = draftSeries.color === color;
                        return (
                          <button
                            key={color}
                            type="button"
                            onClick={() => setDraftSeries({ ...draftSeries, color })}
                            className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition-transform ${
                              active
                                ? 'scale-110 border-ink shadow-sm'
                                : 'border-transparent hover:scale-105'
                            }`}
                            style={{ backgroundColor: color }}
                          >
                            {active && <Check className="h-3 w-3 text-white" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Enable switch + Mode tabs */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={draftSeries.filter.enabled}
                      onChange={(e) =>
                        setDraftSeries({
                          ...draftSeries,
                          filter: {
                            ...draftSeries.filter,
                            enabled: e.target.checked,
                          },
                        })
                      }
                      className="h-4 w-4 rounded accent-[var(--brand-primary)]"
                    />
                    <span>{t('chart.enableSeriesFilter')}</span>
                  </label>

                  <div className="flex items-center rounded-xl border border-line bg-surface-muted p-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftSeries({
                          ...draftSeries,
                          filter: {
                            ...draftSeries.filter,
                            mode: 'visual',
                            enabled: true,
                          },
                        })
                      }
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                        draftSeries.filter.mode === 'visual'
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
                        setDraftSeries({
                          ...draftSeries,
                          filter: {
                            ...draftSeries.filter,
                            mode: 'function',
                            enabled: true,
                          },
                        })
                      }
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                        draftSeries.filter.mode === 'function'
                          ? 'bg-surface text-brand shadow-soft'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      <span>{t('chart.filterModeFunction')}</span>
                    </button>
                  </div>
                </div>

                {draftSeries.filter.mode === 'visual' ? (
                  <div className="space-y-2.5 rounded-xl border border-line bg-surface-muted/40 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-ink-secondary">
                        {t('chart.visualConditionsHint')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftSeries({
                            ...draftSeries,
                            filter: {
                              ...draftSeries.filter,
                              enabled: true,
                              conditions: [
                                ...draftSeries.filter.conditions,
                                {
                                  column: columns[0] || draftSeries.column,
                                  operator: '=',
                                  value: '',
                                },
                              ],
                            },
                          })
                        }
                        className="flex items-center gap-1 rounded-lg bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-brand hover:brightness-95"
                      >
                        <Plus className="h-3 w-3" />
                        <span>{t('query.addCondition')}</span>
                      </button>
                    </div>

                    {draftSeries.filter.conditions.length === 0 ? (
                      <p className="py-4 text-center text-xs text-ink-muted">
                        {t('chart.noConditionsYet')}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {draftSeries.filter.conditions.map((cond, idx) => (
                          <div key={idx} className="flex flex-wrap items-center gap-2">
                            <select
                              value={cond.column}
                              onChange={(e) =>
                                setDraftSeries({
                                  ...draftSeries,
                                  filter: {
                                    ...draftSeries.filter,
                                    conditions: draftSeries.filter.conditions.map((c, i) =>
                                      i === idx ? { ...c, column: e.target.value } : c
                                    ),
                                  },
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
                                setDraftSeries({
                                  ...draftSeries,
                                  filter: {
                                    ...draftSeries.filter,
                                    conditions: draftSeries.filter.conditions.map((c, i) =>
                                      i === idx
                                        ? {
                                            ...c,
                                            operator: e.target.value as SeriesVisualOp,
                                          }
                                        : c
                                    ),
                                  },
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
                                  setDraftSeries({
                                    ...draftSeries,
                                    filter: {
                                      ...draftSeries.filter,
                                      conditions: draftSeries.filter.conditions.map(
                                        (c, i) =>
                                          i === idx
                                            ? { ...c, value: e.target.value }
                                            : c
                                      ),
                                    },
                                  })
                                }
                                placeholder={t('common.search')}
                                className="min-w-[160px] flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                              />
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                setDraftSeries({
                                  ...draftSeries,
                                  filter: {
                                    ...draftSeries.filter,
                                    conditions: draftSeries.filter.conditions.filter(
                                      (_, i) => i !== idx
                                    ),
                                  },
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
                        {fnValidation &&
                          (fnValidation.valid ? (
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
                          ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftSeries({
                              ...draftSeries,
                              filter: {
                                ...draftSeries.filter,
                                functionBody: formatJsFunctionBody(
                                  draftSeries.filter.functionBody
                                ),
                              },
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
                            setDraftSeries({
                              ...draftSeries,
                              filter: {
                                ...draftSeries.filter,
                                functionBody: DEFAULT_FUNCTION_TEMPLATE,
                              },
                            })
                          }
                          className="text-[11px] font-medium text-brand hover:underline"
                        >
                          {t('chart.resetTemplate')}
                        </button>
                      </div>
                    </div>

                    <ResizableEditorFrame>
                      <CodeMirror
                        value={draftSeries.filter.functionBody}
                        height="100%"
                        style={{ height: '100%' }}
                        theme={isDark ? oneDark : 'light'}
                        extensions={fnEditorExtensions}
                        onChange={(val) => {
                          setFnCompileError(null);
                          setDraftSeries({
                            ...draftSeries,
                            filter: {
                              ...draftSeries.filter,
                              enabled: true,
                              functionBody: val,
                            },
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
                    </ResizableEditorFrame>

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
                  onClick={clearDraftFilter}
                  className="rounded-xl px-3 py-2 text-xs font-medium text-rose-500 hover:bg-rose-500/10"
                >
                  {isZh ? '清空过滤' : 'Clear Filter'}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeSeriesModal}
                    className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                  >
                    {t('common.cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={
                      draftSeries.filter.mode === 'function' &&
                      Boolean(fnValidation && !fnValidation.valid)
                    }
                    onClick={saveDraftSeries}
                    className="btn-brand rounded-xl px-4 py-2 text-xs font-semibold shadow-soft disabled:opacity-50"
                  >
                    {isNewSeries ? (isZh ? '添加' : 'Add') : t('common.save')}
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
