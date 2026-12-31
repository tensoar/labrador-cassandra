import { AnimatePresence, motion } from 'framer-motion';
import { Copy, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';

interface CellDetailModalProps {
  open: boolean;
  column: string;
  value: unknown;
  onClose: () => void;
}

export function CellDetailModal({
  open,
  column,
  value,
  onClose,
}: CellDetailModalProps) {
  const { t } = useI18n();
  const toast = useAppStore((s) => s.toast);

  const formatted = (() => {
    if (value === null || value === undefined) return 'NULL';
    const raw = String(value);
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        return JSON.stringify(parsed, null, 2);
      }
    } catch {
      // plain string
    }
    return raw;
  })();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatted);
      toast('success', t('common.copied'));
    } catch {
      // ignore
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
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.16 }}
            className="relative z-10 flex max-h-[80vh] w-full max-w-2xl flex-col rounded-2xl border border-line bg-surface-elevated shadow-card"
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  {t('results.cellDetailTitle')}
                </h3>
                <p className="font-mono text-xs text-brand">{column}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{t('common.copy')}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-5">
              <pre className="whitespace-pre-wrap break-all rounded-xl border border-line bg-surface-muted p-4 font-mono text-xs leading-relaxed text-ink">
                {formatted}
              </pre>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
