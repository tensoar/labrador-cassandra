export type SortDirection = 'asc' | 'desc' | null;

export interface SortState {
  column: string | null;
  direction: SortDirection;
}

export type ColumnFilterOperator =
  | 'contains'
  | 'equals'
  | 'startsWith'
  | 'gt'
  | 'lt'
  | 'notEmpty';

export interface ColumnFilter {
  column: string;
  operator: ColumnFilterOperator;
  value: string;
}

export type CellValue = string | number | boolean | null;
export type DataRow = Record<string, CellValue>;

export function toNumericValue(val: CellValue): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed === '' || !/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(trimmed)) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function detectNumericColumns(rows: DataRow[], columns: string[]): string[] {
  if (rows.length === 0) return [];
  const sample = rows.slice(0, Math.min(rows.length, 100));
  return columns.filter((col) => {
    let validCount = 0;
    let nonEmptyCount = 0;
    for (const row of sample) {
      const val = row[col];
      if (val !== null && val !== undefined && val !== '') {
        nonEmptyCount += 1;
        if (toNumericValue(val) !== null) validCount += 1;
      }
    }
    return nonEmptyCount > 0 && validCount / nonEmptyCount >= 0.7;
  });
}

export function filterAndSortRows(
  rows: DataRow[],
  columns: string[],
  globalSearch: string,
  columnFilters: ColumnFilter[],
  sort: SortState
): DataRow[] {
  const searchLower = globalSearch.trim().toLowerCase();
  const activeFilters = columnFilters.filter(
    (f) => f.operator === 'notEmpty' || f.value.trim().length > 0
  );

  let result = rows.filter((row) => {
    if (searchLower.length > 0) {
      const matchesGlobal = columns.some((col) => {
        const val = row[col];
        if (val === null || val === undefined) return false;
        return String(val).toLowerCase().includes(searchLower);
      });
      if (!matchesGlobal) return false;
    }

    for (const f of activeFilters) {
      const rawVal = row[f.column];
      const strVal = rawVal === null || rawVal === undefined ? '' : String(rawVal);
      const needle = f.value.trim();

      switch (f.operator) {
        case 'notEmpty':
          if (strVal.trim() === '') return false;
          break;
        case 'contains':
          if (!strVal.toLowerCase().includes(needle.toLowerCase())) return false;
          break;
        case 'equals':
          if (strVal.toLowerCase() !== needle.toLowerCase()) return false;
          break;
        case 'startsWith':
          if (!strVal.toLowerCase().startsWith(needle.toLowerCase())) return false;
          break;
        case 'gt': {
          const a = toNumericValue(rawVal);
          const b = toNumericValue(needle);
          if (a === null || b === null) {
            if (!(strVal > needle)) return false;
          } else if (!(a > b)) {
            return false;
          }
          break;
        }
        case 'lt': {
          const a = toNumericValue(rawVal);
          const b = toNumericValue(needle);
          if (a === null || b === null) {
            if (!(strVal < needle)) return false;
          } else if (!(a < b)) {
            return false;
          }
          break;
        }
        default:
          break;
      }
    }

    return true;
  });

  if (sort.column && sort.direction) {
    const col = sort.column;
    const factor = sort.direction === 'asc' ? 1 : -1;
    result = [...result].sort((a, b) => {
      const av = a[col];
      const bv = b[col];
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;

      const an = toNumericValue(av);
      const bn = toNumericValue(bv);
      if (an !== null && bn !== null) {
        return (an - bn) * factor;
      }

      const as = String(av);
      const bs = String(bv);
      return as.localeCompare(bs, undefined, { numeric: true, sensitivity: 'base' }) * factor;
    });
  }

  return result;
}

export interface SeriesStats {
  column: string;
  count: number;
  min: number;
  max: number;
  avg: number;
  latest: number;
}

export function computeSeriesStats(rows: DataRow[], column: string): SeriesStats | null {
  const values: number[] = [];
  for (const row of rows) {
    const num = toNumericValue(row[column]);
    if (num !== null) values.push(num);
  }
  if (values.length === 0) return null;
  let min = values[0];
  let max = values[0];
  let sum = 0;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  return {
    column,
    count: values.length,
    min,
    max,
    avg: sum / values.length,
    latest: values[values.length - 1],
  };
}

export function formatNumberCompact(num: number): string {
  if (!Number.isFinite(num)) return '-';
  if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (Math.abs(num) >= 10_000) return `${(num / 1_000).toFixed(1)}K`;
  if (Number.isInteger(num)) return num.toString();
  return Number(num.toFixed(3)).toString();
}

export function formatCql(raw: string): string {
  const keywords = [
    'SELECT',
    'FROM',
    'WHERE',
    'AND',
    'ORDER BY',
    'GROUP BY',
    'LIMIT',
    'ALLOW FILTERING',
    'INSERT INTO',
    'VALUES',
    'UPDATE',
    'SET',
    'DELETE FROM',
    'CREATE TABLE',
    'CREATE KEYSPACE',
    'DROP TABLE',
    'DROP KEYSPACE',
    'PRIMARY KEY',
  ];

  let out = raw.replace(/\s+/g, ' ').trim();
  for (const kw of keywords) {
    const re = new RegExp(`\\b${kw}\\b`, 'gi');
    out = out.replace(re, kw);
  }

  out = out
    .replace(/\s+(FROM|WHERE|AND|ORDER BY|GROUP BY|LIMIT|ALLOW FILTERING|SET|VALUES)\b/g, '\n$1')
    .replace(/;\s*/g, ';\n\n')
    .trim();

  return out;
}
