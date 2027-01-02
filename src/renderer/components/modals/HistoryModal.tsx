import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Clock,
  Search,
  TerminalSquare,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import dayjs from 'dayjs';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';

export function HistoryModal() {
  const { t } = useI18n();
  const {
    history,
    historyModalOpen,
    setHistoryModalOpen,
    clearHistory,
    selectedConnectionId,
    cqlDraftMap,
    queryTabsMap,
    activeQueryTabMap,
    setCqlDraft,
    setActiveTab,
    toast,
  } = useAppStore();

  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (item) =>
        item.cql.toLowerCase().includes(q) ||
        item.connectionName.toLowerCase().includes(q)
    );
  }, [history, search]);

  const handleLoad = (cql: string) => {
    if (selectedConnectionId) {
      const tabs = queryTabsMap[selectedConnectionId] || [];
      const activeId = activeQueryTabMap[selectedConnectionId];
      const activeTab = tabs.find((tab) => tab.id === activeId) ?? tabs[0];
      const current = activeTab?.cql ?? cqlDraftMap[selectedConnectionId] ?? '';
      const currentTrimmed = current.trimEnd();
      const incoming = cql.trim();
      const nextCql = currentTrimmed
        ? `${currentTrimmed}\n\n${incoming}\n\n`
        : `${incoming}\n\n`;
      setCqlDraft(selectedConnectionId, nextCql);
      setActiveTab('console');
      setHistoryModalOpen(false);
    }
  };

  return (
    <AnimatePresence>
      {historyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setHistoryModalOpen(false)}
            className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 flex max-h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-card"
          >
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <Clock className="h-4.5 w-4.5" />
                </div>
                <h2 className="text-base font-semibold text-ink">
                  {t('history.title')}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await clearHistory();
                      toast('success', t('history.clearedSuccess'));
                    }}
                    className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t('history.clearAll')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setHistoryModalOpen(false)}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="border-b border-line px-6 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('history.searchPlaceholder')}
                  className="w-full rounded-xl border border-line bg-surface-muted py-2 pl-9 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4">
              {filtered.length === 0 ? (
                <div className="py-14 text-center text-sm text-ink-muted">
                  {t('history.empty')}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filtered.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-line bg-surface p-3.5 transition-colors hover:border-brand-border"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                        <div className="flex items-center gap-2">
                          {item.status === 'success' ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 text-rose-500" />
                          )}
                          <span className="font-semibold text-ink-secondary">
                            {item.connectionName}
                          </span>
                          <span>·</span>
                          <span>{dayjs(item.executedAt).format('YYYY-MM-DD HH:mm:ss')}</span>
                          <span>·</span>
                          <span>{item.durationMs} ms</span>
                          {item.status === 'success' && (
                            <>
                              <span>·</span>
                              <span>{t('history.rowsCount', { count: item.rowCount })}</span>
                            </>
                          )}
                        </div>

                        {selectedConnectionId && (
                          <button
                            type="button"
                            onClick={() => handleLoad(item.cql)}
                            className="flex items-center gap-1 rounded-md bg-brand-soft px-2 py-1 text-[11px] font-medium text-brand hover:brightness-95"
                          >
                            <TerminalSquare className="h-3 w-3" />
                            <span>{t('history.loadToEditor')}</span>
                          </button>
                        )}
                      </div>

                      <pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-surface-muted px-3 py-2 font-mono text-xs text-ink">
                        {item.cql}
                      </pre>

                      {item.errorMessage && (
                        <p className="mt-1.5 text-[11px] text-rose-500">
                          {item.errorMessage}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
