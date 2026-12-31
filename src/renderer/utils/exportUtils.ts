import * as XLSX from 'xlsx';
import type { DataRow } from './dataUtils';
import type { ExportSaveResult } from '../../shared/types';

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(rows: DataRow[], columns: string[]): string {
  const header = columns.map(escapeCsvCell).join(',');
  const lines = rows.map((row) => columns.map((col) => escapeCsvCell(row[col])).join(','));
  // Prepend UTF-8 BOM so Excel opens CJK characters cleanly
  return `\uFEFF${[header, ...lines].join('\r\n')}`;
}

export function buildXlsxBase64(
  rows: DataRow[],
  columns: string[],
  sheetName = 'QueryResult'
): string {
  const projected = rows.map((row) => {
    const record: Record<string, unknown> = {};
    for (const col of columns) {
      record[col] = row[col] ?? '';
    }
    return record;
  });

  const ws = XLSX.utils.json_to_sheet(projected, { header: columns });
  // Auto-size columns within sensible limits
  ws['!cols'] = columns.map((col) => {
    let maxLen = col.length;
    for (const row of projected.slice(0, 200)) {
      const len = String(row[col] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 2, 10), 48) };
  });

  const wb = XLSX.utils.book_new();
  const safeSheetName = sheetName.replace(/[\\/*?:[\]]/g, '_').slice(0, 31) || 'Data';
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
  return XLSX.write(wb, { bookType: 'xlsx', type: 'base64' }) as string;
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportQueryData(options: {
  rows: DataRow[];
  columns: string[];
  format: 'xlsx' | 'csv';
  filename: string;
  sheetName?: string;
}): Promise<ExportSaveResult> {
  const { rows, columns, format, filename, sheetName } = options;
  const normalizedName = filename.endsWith(`.${format}`) ? filename : `${filename}.${format}`;

  if (format === 'csv') {
    const contentText = buildCsvContent(rows, columns);
    if (window.labrador?.saveExportFile) {
      return window.labrador.saveExportFile({
        defaultFilename: normalizedName,
        format: 'csv',
        contentText,
      });
    }
    triggerBrowserDownload(new Blob([contentText], { type: 'text/csv;charset=utf-8;' }), normalizedName);
    return { saved: true, filePath: normalizedName };
  }

  const contentBase64 = buildXlsxBase64(rows, columns, sheetName);
  if (window.labrador?.saveExportFile) {
    return window.labrador.saveExportFile({
      defaultFilename: normalizedName,
      format: 'xlsx',
      contentBase64,
    });
  }

  const byteChars = atob(contentBase64);
  const bytes = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i += 1) {
    bytes[i] = byteChars.charCodeAt(i);
  }
  triggerBrowserDownload(
    new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    normalizedName
  );
  return { saved: true, filePath: normalizedName };
}
