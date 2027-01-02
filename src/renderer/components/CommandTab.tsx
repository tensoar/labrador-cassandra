import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { sql } from '@codemirror/lang-sql';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap } from '@codemirror/view';
import {
  ChevronDown,
  Code2,
  Eraser,
  GripHorizontal,
  Loader2,
  Play,
  Plus,
  Save,
  Sparkles,
  TextSelect,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { EMPTY_EDITOR_CQL, useAppStore, type QueryTab } from '../store/useAppStore';
import { cqlDialect } from '../utils/cqlDdlUtils';
import { createCqlSchemaCompletion } from '../utils/cqlCompletion';
import { formatCql } from '../utils/dataUtils';
import { ResultsPanel } from './ResultsPanel';

const SPLIT_STORAGE_KEY = 'labrador.cqlEditorHeight';
const DEFAULT_EDITOR_HEIGHT = 220;
const MIN_EDITOR_HEIGHT = 110;
const MIN_RESULTS_HEIGHT = 160;

export function CommandTab() {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh-CN';
  const {
    selectedConnectionId,
    connectedMap,
    schemaMap,
    cqlDraftMap,
    queryResultMap,
    queryErrorMap,
    executingMap,
    queryTabsMap,
    activeQueryTabMap,
    queryTabsDirtyMap,
    settings,
    setQueryTabCql,
    addQueryTab,
    closeQueryTab,
    setActiveQueryTab,
    renameQueryTab,
    saveQueryTabs,
    executeQuery,
    toast,
  } = useAppStore();

  const [snippetOpen, setSnippetOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedText, setSelectedText] = useState('');
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [editorHeight, setEditorHeight] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(SPLIT_STORAGE_KEY));
      return Number.isFinite(saved) && saved >= MIN_EDITOR_HEIGHT
        ? saved
        : DEFAULT_EDITOR_HEIGHT;
    } catch {
      return DEFAULT_EDITOR_HEIGHT;
    }
  });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorViewRef = useRef<EditorView | null>(null);
  const dragStartY = useRef(0);
  const dragStartHeight = useRef(DEFAULT_EDITOR_HEIGHT);

  const connId = selectedConnectionId || '';
  const isConnected = Boolean(connId && connectedMap[connId]);

  const fallbackTab = useMemo<QueryTab>(
    () => ({
      id: 'default',
      title: isZh ? '查询 1' : 'Query 1',
      cql: cqlDraftMap[connId] ?? EMPTY_EDITOR_CQL,
      result: queryResultMap[connId] ?? null,
      error: queryErrorMap[connId] ?? null,
      executing: Boolean(executingMap[connId]),
    }),
    [connId, cqlDraftMap, queryResultMap, queryErrorMap, executingMap, isZh]
  );

  const tabs = useMemo(() => {
    const existing = queryTabsMap[connId];
    return existing && existing.length > 0 ? existing : [fallbackTab];
  }, [queryTabsMap, connId, fallbackTab]);

  const activeTab = useMemo(() => {
    const activeId = activeQueryTabMap[connId];
    return tabs.find((tab) => tab.id === activeId) ?? tabs[0];
  }, [tabs, activeQueryTabMap, connId]);

  const cql = activeTab.cql;
  const result = activeTab.result;
  const error = activeTab.error;
  const executing = activeTab.executing;

  // Reset selection state when switching tabs or clusters
  useEffect(() => {
    setSelectedText('');
  }, [connId, activeTab.id]);

  const handleDragStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsDragging(true);
      dragStartY.current = e.clientY;
      dragStartHeight.current = editorHeight;
    },
    [editorHeight]
  );

  useEffect(() => {
    if (!isDragging) return;

    const handleMove = (e: MouseEvent) => {
      const delta = e.clientY - dragStartY.current;
      const containerH = containerRef.current?.clientHeight ?? 700;
      const maxEditorH = Math.max(MIN_EDITOR_HEIGHT, containerH - MIN_RESULTS_HEIGHT - 88);
      const next = Math.min(
        Math.max(MIN_EDITOR_HEIGHT, dragStartHeight.current + delta),
        maxEditorH
      );
      setEditorHeight(next);
    };

    const handleUp = () => {
      setIsDragging(false);
    };

    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [isDragging]);

  useEffect(() => {
    try {
      localStorage.setItem(SPLIT_STORAGE_KEY, String(Math.round(editorHeight)));
    } catch {
      // ignore storage errors
    }
  }, [editorHeight]);

  const runCqlText = useCallback(
    async (textToRun: string) => {
      const trimmed = textToRun.trim();
      if (!connId || !isConnected || !trimmed || executing) return;
      const res = await executeQuery(
        connId,
        trimmed,
        activeTab.id === 'default' ? undefined : activeTab.id
      );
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
    },
    [connId, isConnected, executing, executeQuery, activeTab.id, toast, t]
  );

  const handleExecute = useCallback(() => {
    void runCqlText(cql);
  }, [runCqlText, cql]);

  const handleExecuteSelection = useCallback(() => {
    const view = editorViewRef.current;
    const liveSel = view
      ? view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)
      : selectedText;
    if (!liveSel.trim()) {
      toast('warning', isZh ? '请先在编辑器中选中要执行的 CQL 语句' : 'Select CQL text first');
      return;
    }
    void runCqlText(liveSel);
  }, [selectedText, runCqlText, toast, isZh]);

  const [savingTabs, setSavingTabs] = useState(false);

  const hasUnsavedTabs = Boolean(
    queryTabsDirtyMap[connId] || tabs.some((tab) => tab.dirty)
  );

  const handleSaveTabs = useCallback(async () => {
    if (!connId || savingTabs) return;
    setSavingTabs(true);
    try {
      const res = await saveQueryTabs(connId);
      if (res.saved) {
        toast(
          'success',
          isZh
            ? `已保存 ${tabs.length} 个 CQL 标签页`
            : `Saved ${tabs.length} CQL tab(s)`
        );
      } else {
        toast('error', res.error || (isZh ? '保存失败' : 'Failed to save tabs'));
      }
    } finally {
      setSavingTabs(false);
    }
  }, [connId, savingTabs, saveQueryTabs, toast, isZh, tabs.length]);

  // Global Ctrl+S / Cmd+S shortcut while CQL tab is mounted
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveTabs();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveTabs]);

  const handleCommitRename = (tabId: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed && tabId !== 'default') {
      renameQueryTab(connId, tabId, trimmed);
    }
    setEditingTabId(null);
    setEditingTitle('');
  };

  const handleUpdateCurrentCql = useCallback(
    (nextCql: string) => {
      if (!connId) return;
      setQueryTabCql(connId, activeTab.id, nextCql);
    },
    [connId, activeTab.id, setQueryTabCql]
  );

  const keyspaces = useMemo(() => schemaMap[connId] || [], [schemaMap, connId]);

  const cqlSchema = useMemo(() => {
    const schema: Record<string, Record<string, string[]>> = {};
    for (const ks of keyspaces) {
      const tableMap: Record<string, string[]> = {};
      for (const tbl of ks.tables) {
        tableMap[tbl.name] = tbl.columns.map((c) => c.name);
      }
      schema[ks.name] = tableMap;
    }
    return schema;
  }, [keyspaces]);

  const editorExtensions = useMemo(() => {
    const runKeymap = keymap.of([
      {
        key: 'Mod-s',
        preventDefault: true,
        run: () => {
          void handleSaveTabs();
          return true;
        },
      },
      {
        key: 'Mod-Shift-Enter',
        run: () => {
          handleExecuteSelection();
          return true;
        },
      },
      {
        key: 'Mod-Enter',
        run: () => {
          handleExecute();
          return true;
        },
      },
    ]);

    const selectionListener = EditorView.updateListener.of((update) => {
      if (update.selectionSet || update.docChanged) {
        const sel = update.state.selection.main;
        const text = sel.empty ? '' : update.state.sliceDoc(sel.from, sel.to);
        setSelectedText(text);
      }
    });

    const schemaCompletion = cqlDialect.language.data.of({
      autocomplete: createCqlSchemaCompletion(keyspaces),
    });

    const fullHeightTheme = EditorView.theme({
      '&': {
        height: '100%',
      },
      '.cm-scroller': {
        height: '100%',
        overflow: 'auto',
      },
      '.cm-content': {
        minHeight: '100%',
      },
      '.cm-gutters': {
        minHeight: '100%',
      },
    });

    return [
      sql({
        dialect: cqlDialect,
        schema: cqlSchema,
        upperCaseKeywords: true,
      }),
      schemaCompletion,
      runKeymap,
      selectionListener,
      fullHeightTheme,
    ];
  }, [cqlSchema, keyspaces, handleExecute, handleExecuteSelection, handleSaveTabs]);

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

  const hasSelection = selectedText.trim().length > 0;

  if (!isConnected) {
    return (
      <div className="flex h-full items-center justify-center bg-surface-canvas p-8 text-sm text-ink-secondary">
        {t('connection.notConnectedHint')}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex h-full min-h-0 flex-col bg-surface-canvas">
      {/* Multi-tab CQL Query Bar */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-surface-muted/60 px-2 pt-1.5">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab.id;
          const isEditing = editingTabId === tab.id;
          return (
            <div
              key={tab.id}
              onClick={() => {
                if (tab.id !== 'default') {
                  setActiveQueryTab(connId, tab.id);
                }
              }}
              onDoubleClick={() => {
                if (tab.id === 'default') return;
                setEditingTabId(tab.id);
                setEditingTitle(tab.title);
              }}
              className={`group flex max-w-[190px] shrink-0 cursor-pointer items-center gap-1.5 rounded-t-lg border border-b-0 px-2.5 py-1.5 text-xs transition-colors ${
                isActive
                  ? 'border-line bg-surface font-semibold text-ink shadow-sm'
                  : 'border-transparent bg-transparent text-ink-secondary hover:bg-surface-hover hover:text-ink'
              }`}
            >
              {tab.executing && (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-brand" />
              )}
              {isEditing ? (
                <input
                  type="text"
                  autoFocus
                  value={editingTitle}
                  onChange={(e) => setEditingTitle(e.target.value)}
                  onBlur={() => handleCommitRename(tab.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCommitRename(tab.id);
                    if (e.key === 'Escape') setEditingTabId(null);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-24 rounded border border-brand bg-surface px-1 py-0 text-xs text-ink focus:outline-none"
                />
              ) : (
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate">{tab.title}</span>
                  {tab.dirty && (
                    <span
                      title={isZh ? '有未保存的修改（Ctrl+S 保存）' : 'Unsaved changes (Ctrl+S)'}
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
                    />
                  )}
                </span>
              )}
              {tabs.length > 1 && (
                <button
                  type="button"
                  title={isZh ? '关闭标签页' : 'Close tab'}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeQueryTab(connId, tab.id);
                  }}
                  className="rounded p-0.5 text-ink-muted opacity-60 hover:bg-rose-500/15 hover:text-rose-500 group-hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          title={isZh ? '新建 CQL 标签页' : 'New CQL tab'}
          onClick={() => addQueryTab(connId)}
          className="mb-1 ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-dashed border-line text-ink-muted transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Editor Toolbar + Resizable Area */}
      <div className="flex shrink-0 flex-col bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
          <div className="flex flex-wrap items-center gap-2">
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
              disabled={executing || !hasSelection}
              onClick={handleExecuteSelection}
              title={
                isZh
                  ? '仅执行鼠标选中的 CQL（Ctrl+Shift+Enter）'
                  : 'Run selected CQL (Ctrl+Shift+Enter)'
              }
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                hasSelection
                  ? 'border-brand-border bg-brand-soft text-brand hover:brightness-95'
                  : 'border-line bg-surface text-ink-secondary'
              }`}
            >
              <TextSelect className="h-3.5 w-3.5" />
              <span>
                {isZh ? '执行选中' : 'Run Selection'}
                {hasSelection ? ` (${selectedText.trim().length})` : ''}
              </span>
            </button>

            <button
              type="button"
              disabled={!cql.trim()}
              onClick={() => handleUpdateCurrentCql(formatCql(cql))}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5 text-brand" />
              <span>{t('query.format')}</span>
            </button>

            <button
              type="button"
              disabled={savingTabs}
              onClick={() => void handleSaveTabs()}
              title={
                isZh
                  ? '保存当前连接的所有 CQL 标签页（下次连接自动加载）'
                  : 'Save all CQL tabs for this connection (auto-loaded on next connect)'
              }
              className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-brand-border hover:bg-surface-hover hover:text-brand disabled:opacity-40"
            >
              <Save className={`h-3.5 w-3.5 ${hasUnsavedTabs ? 'text-amber-500' : ''}`} />
              <span>{isZh ? '保存标签页' : 'Save Tabs'}</span>
              {hasUnsavedTabs && (
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              )}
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
                          handleUpdateCurrentCql(sn.code);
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
              disabled={!cql.trim()}
              onClick={() => handleUpdateCurrentCql(EMPTY_EDITOR_CQL)}
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-rose-500 disabled:opacity-40"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>{t('query.clearEditor')}</span>
            </button>
          </div>

          <span className="hidden rounded-md bg-surface-muted px-2 py-0.5 font-mono text-[10px] text-ink-muted sm:inline">
            {isZh
              ? 'Ctrl+S 保存 · Ctrl+Enter 全部 · Ctrl+Shift+Enter 选中 · Ctrl+Space 补全'
              : 'Ctrl+S Save · Ctrl+Enter All · Ctrl+Shift+Enter Selection · Ctrl+Space Complete'}
          </span>
        </div>

        <div
          className="relative min-h-0 w-full overflow-hidden font-mono"
          style={{
            height: `${editorHeight}px`,
            maxHeight: `${editorHeight}px`,
            fontSize: `${settings.editorFontSize}px`,
          }}
        >
          <CodeMirror
            key={`${connId}:${activeTab.id}`}
            value={cql}
            className="h-full"
            height={`${editorHeight}px`}
            maxHeight={`${editorHeight}px`}
            theme={settings.themeMode === 'dark' ? oneDark : 'light'}
            extensions={editorExtensions}
            placeholder={t('query.editorPlaceholder')}
            basicSetup={{
              lineNumbers: true,
              foldGutter: false,
              highlightActiveLine: true,
              autocompletion: true,
              bracketMatching: true,
              closeBrackets: true,
            }}
            onCreateEditor={(view) => {
              editorViewRef.current = view;
            }}
            onChange={(val) => handleUpdateCurrentCql(val)}
          />
        </div>
      </div>

      {/* Draggable Split Handle */}
      <div
        role="separator"
        aria-orientation="horizontal"
        title={t('query.resizeSplitHint')}
        onMouseDown={handleDragStart}
        onDoubleClick={() => setEditorHeight(DEFAULT_EDITOR_HEIGHT)}
        className={`group relative flex h-2.5 shrink-0 cursor-row-resize items-center justify-center border-y border-line transition-colors ${
          isDragging ? 'bg-brand-soft' : 'bg-surface-muted/60 hover:bg-brand-soft/70'
        }`}
      >
        <div
          className={`flex items-center justify-center rounded-full px-3 transition-colors ${
            isDragging ? 'text-brand' : 'text-ink-muted group-hover:text-brand'
          }`}
        >
          <GripHorizontal className="h-3.5 w-3.5" />
        </div>
      </div>

      {/* Results Area (Table + Filter + Sort + Export + Responsive Curve Chart) */}
      <div className="min-h-0 flex-1">
        <ResultsPanel result={result} error={error} executing={executing} />
      </div>
    </div>
  );
}
