import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function ToastContainer() {
  const toasts = useAppStore((s) => s.toasts);
  const dismiss = useAppStore((s) => s.dismissToast);

  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const Icon =
            t.type === 'success'
              ? CheckCircle2
              : t.type === 'error'
              ? XCircle
              : t.type === 'warning'
              ? AlertTriangle
              : Info;
          const colorClass =
            t.type === 'success'
              ? 'text-emerald-500'
              : t.type === 'error'
              ? 'text-rose-500'
              : t.type === 'warning'
              ? 'text-amber-500'
              : 'text-sky-500';

          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-xl border border-line bg-surface-elevated px-3.5 py-2.5 text-sm text-ink shadow-card backdrop-blur-md"
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${colorClass}`} />
              <span className="flex-1 break-words leading-snug">{t.text}</span>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="rounded-md p-0.5 text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
