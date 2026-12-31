import { useMemo, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { sql } from '@codemirror/lang-sql';
import { oneDark } from '@codemirror/theme-one-dark';
import { keymap } from '@codemirror/view';
import {
  ChevronDown,
  Code2,
  Eraser,
  Loader2,
  Play,
  Sparkles,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { formatCql } from '../utils/dataUtils';
import { ResultsPanel } from './ResultsPanel';

export function CommandTab() {
  const { t } = useI18n();
  const {
    selectedConnectionId,
    connectedMap,
    cqlDraftMap,
    queryResultMap,
    queryErrorMap,
    executingMap,
    settings,
    setCqlDraft,
    executeQuery,
    toast,
  } = useAppStore();

  const [snippetOpen, setSnippetOpen] = useState(false);

  const connId = selectedConnectionId || '';
  const isConnected = Boolean(connId && connectedMap[connId]);
  const cql = cqlDraftMap[connId] ?? '';
  const result = queryResultMap[connId] ?? null;
  const error = queryErrorMap[connId] ?? null;
  const executing = Boolean(executingMap[connId]);

  const handleExecute = async () => {
    if (!connId || !isConnected || !cql.trim() || executing) return;
    const res = await executeQuery(connId, cql);
    if (res) {
      if (res.isSelect) {
        toast(
          'success',
          t('query.executedRows', {
            count: res.rowCount,
            duration: res.durationMs,
          })
        );
      } else {
        toast('success', t('query.executedSuccess', { duration: res.durationMs }));
      }
    }
  };

  const editorExtensions = useMemo(() => {
    const runKeymap = keymap.of([
      {
        key: 'Mod-Enter',
        run: () => {
          void handleExecute();
          return true;
        },
      },
    ]);
    return [sql(), runKeymap];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connId, isConnected, cql, executing]);

  const snippets = [
    {
      label: t('query.snippetSelect'),
      code: 'SELECT * FROM keyspace_name.table_name LIMIT 100;',
    },
    {
      label: t('query.snippetKeyspaces'),
      code: 'SELECT keyspace_name, replication FROM system_schema.keyspaces;',
    },
    {
      label: t('query.snippetTables'),
      code: "SELECT table_name FROM system_schema.tables WHERE keyspace_name = 'system_schema';",
    },
    {
      label: t('query.snippetLocal'),
      code: 'SELECT cluster_name, data_center, rack, release_version FROM system.local;',
    },
  ];

  if (!isConnected) {
    return (
      <div className="flex h-full items-center justify-center bg-surface-canvas p-8 text-sm text-ink-secondary">
        {t('connection.notConnectedHint')}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-canvas">
      {/* Editor Toolbar + Area */}
      <div className="flex shrink-0 flex-col border-b border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={executing || !cql.trim()}
              onClick={handleExecute}
              className="btn-brand flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold shadow-soft disabled:opacity-50"
            >
              {executing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              <span>{executing ? t('query.executing') : t('query.execute')}</span>
            </button>

            <button
              type="button"
              disabled={!cql.trim()}
              onClick={() => setCqlDraft(connId, formatCql(cql))}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5 text-brand" />
              <span>{t('query.format')}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setSnippetOpen((v) => !v)}
                className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>{t('query.snippets')}</span>
                <ChevronDown className="h-3 w-3" />
              </button>

              {snippetOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setSnippetOpen(false)}
                  />
                  <div className="absolute left-0 top-full z-30 mt-1 w-72 overflow-hidden rounded-xl border border-line bg-surface-elevated p-1.5 shadow-card">
                    {snippets.map((sn) => (
                      <button
                        key={sn.label}
                        type="button"
                        onClick={() => {
                          setCqlDraft(connId, sn.code);
                          setSnippetOpen(false);
                        }}
                        className="flex w-full flex-col rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-surface-hover"
                      >
                        <span className="text-xs font-medium text-ink">
                          {sn.label}
                        </span>
                        <span className="mt-0.5 truncate font-mono text-[10px] text-ink-muted">
                          {sn.code}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              disabled={!cql}
              onClick={() => setCqlDraft(connId, '')}
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-rose-500 disabled:opacity-40"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>{t('query.clearEditor')}</span>
            </button>
          </div>

          <span className="hidden rounded-md bg-surface-muted px-2 py-0.5 font-mono text-[10px] text-ink-muted sm:inline">
            {t('query.shortcutHint')}
          </span>
        </div>

        <div
          className="h-48 w-full overflow-hidden"
          style={{ fontSize: settings.editorFontSize }}
        >
          <CodeMirror
            value={cql}
            height="192px"
            theme={settings.themeMode === 'dark' ? oneDark : 'light'}
            extensions={editorExtensions}
            placeholder={t('query.editorPlaceholder')}
            basicSetup={{
              lineNumbers: true,
              foldGutter: false,
              highlightActiveLine: true,
              autocompletion: true,
            }}
            onChange={(val) => setCqlDraft(connId, val)}
          />
        </div>
      </div>

      {/* Results Area (Table + Filter + Sort + Export + Responsive Curve Chart) */}
      <div className="min-h-0 flex-1">
        <ResultsPanel result={result} error={error} executing={executing} />
      </div>
    </div>
  );
}
