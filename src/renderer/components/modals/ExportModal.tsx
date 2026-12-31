import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Download, FileSpreadsheet, FileText, Loader2, X } from 'lucide-react';
import dayjs from 'dayjs';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { detectNumericColumns, type DataRow } from '../../utils/dataUtils';
import { exportQueryData } from '../../utils/exportUtils';

interface ExportModalProps {
  open: boolean;
  columns: string[];
  allRows: DataRow[];
  filteredRows: DataRow[];
  onClose: () => void;
}

export function ExportModal({
  open,
  columns,
  allRows,
  filteredRows,
  onClose,
}: ExportModalProps) {
  const { t } = useI18n();
  const toast = useAppStore((s) => s.toast);

  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [scope, setScope] = useState<'filtered' | 'all'>('filtered');
  const [filename, setFilename] = useState('');
  const [sheetName, setSheetName] = useState('QueryResult');
  const [selectedCols, setSelectedCols] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);

  const numericCols = useMemo(
    () => detectNumericColumns(filteredRows.length > 0 ? filteredRows : allRows, columns),
    [filteredRows, allRows, columns]
  );

  useEffect(() => {
    if (open) {
      setSelectedCols(columns);
      setFilename(`labrador_export_${dayjs().format('YYYYMMDD_HHmmss')}`);
      setScope(filteredRows.length !== allRows.length ? 'filtered' : 'all');
    }
  }, [open, columns, filteredRows.length, allRows.length]);

  const toggleCol = (col: string) => {
    setSelectedCols((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  const handleInvert = () => {
    setSelectedCols((prev) => columns.filter((c) => !prev.includes(c)));
  };

  const handleExport = async () => {
    if (selectedCols.length === 0) {
      toast('warning', t('exportModal.noColumnSelected'));
      return;
    }
    setExporting(true);
    try {
      const targetRows = scope === 'filtered' ? filteredRows : allRows;
      // Preserve column order from query result
      const orderedCols = columns.filter((c) => selectedCols.includes(c));
      const res = await exportQueryData({
        rows: targetRows,
        columns: orderedCols,
        format,
        filename: filename.trim() || `labrador_export_${Date.now()}`,
        sheetName: sheetName.trim() || 'QueryResult',
      });
      if (res.canceled) return;
      if (res.saved) {
        toast('success', t('exportModal.exportSuccess', { path: res.filePath || filename }));
        onClose();
      } else {
        toast('error', t('exportModal.exportFailed', { error: res.error || 'Unknown' }));
      }
    } catch (err) {
      toast(
        'error',
        t('exportModal.exportFailed', {
          error: err instanceof Error ? err.message : String(err),
        })
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-card"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  {t('exportModal.title')}
                </h2>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  {t('exportModal.subtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Format Selection */}
              <div>
                <label className="mb-2 block text-xs font-semibold text-ink-secondary">
                  {t('exportModal.format')}
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setFormat('xlsx')}
                    className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                      format === 'xlsx'
                        ? 'border-brand bg-brand-soft ring-1 ring-brand-border'
                        : 'border-line bg-surface-muted/50 hover:border-line-strong'
                    }`}
                  >
                    <FileSpreadsheet
                      className={`mt-0.5 h-5 w-5 shrink-0 ${
                        format === 'xlsx' ? 'text-brand' : 'text-ink-muted'
                      }`}
                    />
                    <div>
                      <div className="text-sm font-semibold text-ink">Excel (.xlsx)</div>
                      <div className="mt-0.5 text-[11px] text-ink-secondary">
                        {t('exportModal.xlsxDesc')}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormat('csv')}
                    className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                      format === 'csv'
                        ? 'border-brand bg-brand-soft ring-1 ring-brand-border'
                        : 'border-line bg-surface-muted/50 hover:border-line-strong'
                    }`}
                  >
                    <FileText
                      className={`mt-0.5 h-5 w-5 shrink-0 ${
                        format === 'csv' ? 'text-brand' : 'text-ink-muted'
                      }`}
                    />
                    <div>
                      <div className="text-sm font-semibold text-ink">CSV (.csv)</div>
                      <div className="mt-0.5 text-[11px] text-ink-secondary">
                        {t('exportModal.csvDesc')}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Scope + Filename */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                    {t('exportModal.scope')}
                  </label>
                  <div className="space-y-1.5">
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface-muted/40 px-3 py-2 text-xs text-ink">
                      <input
                        type="radio"
                        name="export-scope"
                        checked={scope === 'filtered'}
                        onChange={() => setScope('filtered')}
                        className="accent-[var(--brand-primary)]"
                      />
                      <span>
                        {t('exportModal.scopeFiltered', { count: filteredRows.length })}
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface-muted/40 px-3 py-2 text-xs text-ink">
                      <input
                        type="radio"
                        name="export-scope"
                        checked={scope === 'all'}
                        onChange={() => setScope('all')}
                        className="accent-[var(--brand-primary)]"
                      />
                      <span>{t('exportModal.scopeAll', { count: allRows.length })}</span>
                    </label>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                      {t('exportModal.filename')}
                    </label>
                    <input
                      type="text"
                      value={filename}
                      onChange={(e) => setFilename(e.target.value)}
                      className="w-full rounded-xl border border-line bg-surface-muted px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:bg-surface focus:outline-none"
                    />
                  </div>
                  {format === 'xlsx' && (
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                        {t('exportModal.sheetName')}
                      </label>
                      <input
                        type="text"
                        value={sheetName}
                        onChange={(e) => setSheetName(e.target.value)}
                        className="w-full rounded-xl border border-line bg-surface-muted px-3 py-2 text-xs text-ink focus:border-brand focus:bg-surface focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Manual Column Checkbox Picker */}
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-ink-secondary">
                      {t('exportModal.selectColumns')}
                    </span>
                    <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">
                      {t('exportModal.selectedCount', {
                        selected: selectedCols.length,
                        total: columns.length,
                      })}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSelectedCols(columns)}
                      className="rounded-md px-2 py-1 font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                    >
                      {t('common.selectAll')}
                    </button>
                    <button
                      type="button"
                      onClick={handleInvert}
                      className="rounded-md px-2 py-1 font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                    >
                      {t('common.invert')}
                    </button>
                    {numericCols.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedCols(numericCols)}
                        className="rounded-md px-2 py-1 font-medium text-brand hover:bg-brand-soft"
                      >
                        {t('exportModal.numericOnly')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedCols([])}
                      className="rounded-md px-2 py-1 font-medium text-ink-muted hover:bg-surface-hover hover:text-rose-500"
                    >
                      {t('common.clear')}
                    </button>
                  </div>
                </div>

                <div className="grid max-h-52 grid-cols-2 gap-1.5 overflow-y-auto rounded-xl border border-line bg-surface-muted/40 p-2.5 sm:grid-cols-3">
                  {columns.map((col) => {
                    const checked = selectedCols.includes(col);
                    return (
                      <button
                        key={col}
                        type="button"
                        onClick={() => toggleCol(col)}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-all ${
                          checked
                            ? 'border-brand-border bg-brand-soft text-ink'
                            : 'border-transparent bg-surface text-ink-secondary hover:border-line'
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            checked
                              ? 'border-brand bg-brand text-white'
                              : 'border-line-strong bg-surface'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                        <span className="truncate font-mono">{col}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 border-t border-line bg-surface-muted/40 px-6 py-3.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-line bg-surface px-4 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={exporting || selectedCols.length === 0}
                onClick={handleExport}
                className="btn-brand flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-soft disabled:opacity-50"
              >
                {exporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>
                  {exporting ? t('exportModal.exporting') : t('exportModal.confirmExport')}
                </span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
