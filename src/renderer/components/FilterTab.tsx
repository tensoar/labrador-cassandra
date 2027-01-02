import { useEffect, useMemo } from 'react';
import { Loader2, Play, Plus, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n';
import {
  DEFAULT_VISUAL_FILTER_STATE,
  useAppStore,
  type VisualWhereCondition,
} from '../store/useAppStore';
import { ResultsPanel } from './ResultsPanel';

type WhereCondition = VisualWhereCondition;

const NUMERIC_TYPES = new Set([
  'int',
  'bigint',
  'smallint',
  'tinyint',
  'varint',
  'float',
  'double',
  'decimal',
  'counter',
  'boolean',
]);

const UNQUOTED_TYPES = new Set([...NUMERIC_TYPES, 'uuid', 'timeuuid', 'blob']);

function splitInValues(raw: string): string[] {
  let inner = raw.trim();
  if (inner.startsWith('(') && inner.endsWith(')')) {
    inner = inner.slice(1, -1).trim();
  }
  const items: string[] = [];
  let current = '';
  let quote: "'" | '"' | null = null;

  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (quote) {
      current += ch;
      if (ch === quote) {
        // Handle escaped doubled quote '' inside single-quoted CQL strings
        if (inner[i + 1] === quote) {
          current += inner[i + 1];
          i += 1;
        } else {
          quote = null;
        }
      }
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
    } else if (ch === ',' || ch === '，') {
      const trimmed = current.trim();
      if (trimmed.length > 0) items.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }
  const tail = current.trim();
  if (tail.length > 0) items.push(tail);
  return items;
}

function formatCqlLiteral(raw: string, colType?: string): string {
  const isUnquoted = Boolean(colType && UNQUOTED_TYPES.has(colType));
  const isEpochTimestamp = colType === 'timestamp' && /^-?\d+$/.test(raw);
  const isAlreadyQuoted =
    (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) ||
    (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2);
  if (isUnquoted || isEpochTimestamp || isAlreadyQuoted) {
    return raw;
  }
  return `'${raw.replace(/'/g, "''")}'`;
}

export function FilterTab() {
  const { t } = useI18n();
  const {
    selectedConnectionId,
    connectedMap,
    schemaMap,
    queryResultMap,
    queryErrorMap,
    executingMap,
    filterStateMap,
    setVisualFilterState,
    executeQuery,
    setCqlDraft,
    toast,
  } = useAppStore();

  const connId = selectedConnectionId || '';
  const isConnected = Boolean(connId && connectedMap[connId]);
  const keyspaces = useMemo(() => schemaMap[connId] || [], [schemaMap, connId]);

  const filterState = filterStateMap[connId] ?? DEFAULT_VISUAL_FILTER_STATE;
  const { selectedKs, selectedTable, conditions, limit, allowFiltering } = filterState;

  const setSelectedKs = (val: string) =>
    connId && setVisualFilterState(connId, { selectedKs: val });
  const setSelectedTable = (val: string) =>
    connId && setVisualFilterState(connId, { selectedTable: val });
  const setConditions = (
    val: WhereCondition[] | ((prev: WhereCondition[]) => WhereCondition[])
  ) =>
    connId &&
    setVisualFilterState(connId, (prev) => ({
      conditions: typeof val === 'function' ? val(prev.conditions) : val,
    }));
  const setLimit = (val: number) =>
    connId && setVisualFilterState(connId, { limit: val });
  const setAllowFiltering = (val: boolean) =>
    connId && setVisualFilterState(connId, { allowFiltering: val });

  const tables = useMemo(() => {
    const ks = keyspaces.find((k) => k.name === selectedKs);
    return ks?.tables || [];
  }, [keyspaces, selectedKs]);

  const columns = useMemo(() => {
    const tbl = tables.find((tb) => tb.name === selectedTable);
    return tbl?.columns || [];
  }, [tables, selectedTable]);

  useEffect(() => {
    if (keyspaces.length > 0 && !selectedKs) {
      const firstUserKs = keyspaces.find((k) => !k.isSystem) || keyspaces[0];
      setSelectedKs(firstUserKs.name);
    }
  }, [keyspaces, selectedKs]);

  useEffect(() => {
    if (tables.length > 0 && !tables.some((tb) => tb.name === selectedTable)) {
      setSelectedTable(tables[0].name);
      setConditions([]);
    } else if (tables.length === 0) {
      setSelectedTable('');
      setConditions([]);
    }
  }, [tables, selectedTable]);

  const generatedCql = useMemo(() => {
    if (!selectedKs || !selectedTable) return '';
    const clauses = conditions
      .filter((c) => c.column && c.value.trim().length > 0)
      .map((c) => {
        const colMeta = columns.find((col) => col.name === c.column);
        const raw = c.value.trim();
        const colType = colMeta?.typeName;
        if (c.operator === 'IN') {
          const items = splitInValues(raw).map((item) =>
            formatCqlLiteral(item, colType)
          );
          return `${c.column} IN (${items.join(', ')})`;
        }
        return `${c.column} ${c.operator} ${formatCqlLiteral(raw, colType)}`;
      });

    let cql = `SELECT * FROM ${selectedKs}.${selectedTable}`;
    if (clauses.length > 0) {
      cql += ` WHERE ${clauses.join(' AND ')}`;
    }
    if (limit > 0) {
      cql += ` LIMIT ${limit}`;
    }
    if (allowFiltering && clauses.length > 0) {
      cql += ' ALLOW FILTERING';
    }
    return `${cql};`;
  }, [selectedKs, selectedTable, conditions, columns, limit, allowFiltering]);

  const addCondition = () => {
    if (columns.length === 0) return;
    setConditions((prev) => [
      ...prev,
      { column: columns[0].name, operator: '=', value: '' },
    ]);
  };

  const executing = Boolean(executingMap[connId]);

  const handleRun = async () => {
    if (!connId || !generatedCql || executing) return;
    setCqlDraft(connId, generatedCql);
    const res = await executeQuery(connId, generatedCql);
    if (res && res.isSelect) {
      toast(
        'success',
        t('query.executedRows', {
          count: res.rowCount,
          duration: res.durationMs,
        })
      );
    }
  };

  if (!isConnected) {
    return (
      <div className="flex h-full items-center justify-center bg-surface-canvas p-8 text-sm text-ink-secondary">
        {t('connection.notConnectedHint')}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-canvas">
      {/* Builder Card */}
      <div className="shrink-0 space-y-3 border-b border-line bg-surface p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[180px] flex-1 sm:max-w-xs">
            <label className="mb-1 block text-xs font-medium text-ink-secondary">
              {t('query.keyspace')}
            </label>
            <select
              value={selectedKs}
              onChange={(e) => setSelectedKs(e.target.value)}
              className="w-full rounded-xl border border-line bg-surface-muted px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:bg-surface focus:outline-none"
            >
              <option value="">{t('query.selectKeyspace')}</option>
              {keyspaces.map((ks) => (
                <option key={ks.name} value={ks.name}>
                  {ks.name}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[180px] flex-1 sm:max-w-xs">
            <label className="mb-1 block text-xs font-medium text-ink-secondary">
              {t('query.table')}
            </label>
            <select
              value={selectedTable}
              onChange={(e) => setSelectedTable(e.target.value)}
              className="w-full rounded-xl border border-line bg-surface-muted px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:bg-surface focus:outline-none"
            >
              <option value="">{t('query.selectTable')}</option>
              {tables.map((tbl) => (
                <option key={tbl.name} value={tbl.name}>
                  {tbl.name}
                </option>
              ))}
            </select>
          </div>

          <div className="w-28">
            <label className="mb-1 block text-xs font-medium text-ink-secondary">
              {t('query.limit')}
            </label>
            <input
              type="number"
              min={1}
              max={10000}
              value={limit}
              onChange={(e) => setLimit(Math.max(1, Number(e.target.value) || 100))}
              className="w-full rounded-xl border border-line bg-surface-muted px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:bg-surface focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface-muted/60 px-3 py-2 text-xs text-ink-secondary">
            <input
              type="checkbox"
              checked={allowFiltering}
              onChange={(e) => setAllowFiltering(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[var(--brand-primary)]"
            />
            <span className="font-mono">{t('query.allowFiltering')}</span>
          </label>

          <button
            type="button"
            disabled={!generatedCql || executing}
            onClick={handleRun}
            className="btn-brand flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-soft disabled:opacity-50"
          >
            {executing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            <span>{t('query.runVisualQuery')}</span>
          </button>
        </div>

        {/* WHERE conditions */}
        {!selectedKs || !selectedTable ? (
          <p className="text-xs text-ink-muted">{t('query.noTableSelected')}</p>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium text-ink-secondary">
                {t('query.conditions')}
              </span>
              <button
                type="button"
                onClick={addCondition}
                className="flex items-center gap-1 rounded-lg border border-brand-border/50 bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand hover:brightness-95"
              >
                <Plus className="h-3 w-3" />
                <span>{t('query.addCondition')}</span>
              </button>
            </div>

            {conditions.length > 0 && (
              <div className="space-y-1.5">
                {conditions.map((cond, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2">
                    <select
                      value={cond.column}
                      onChange={(e) =>
                        setConditions((prev) =>
                          prev.map((c, i) =>
                            i === idx ? { ...c, column: e.target.value } : c
                          )
                        )
                      }
                      className="rounded-lg border border-line bg-surface-muted px-2.5 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                    >
                      {columns.map((col) => (
                        <option key={col.name} value={col.name}>
                          {col.name} ({col.typeName}
                          {col.isPartitionKey
                            ? ' · PK'
                            : col.isClusteringKey
                            ? ' · CK'
                            : ''}
                          )
                        </option>
                      ))}
                    </select>

                    <select
                      value={cond.operator}
                      onChange={(e) =>
                        setConditions((prev) =>
                          prev.map((c, i) =>
                            i === idx
                              ? {
                                  ...c,
                                  operator: e.target.value as WhereCondition['operator'],
                                }
                              : c
                          )
                        )
                      }
                      className="rounded-lg border border-line bg-surface-muted px-2.5 py-1.5 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                    >
                      {(['=', '>', '<', '>=', '<=', 'IN'] as const).map((op) => (
                        <option key={op} value={op}>
                          {op}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={cond.value}
                      onChange={(e) =>
                        setConditions((prev) =>
                          prev.map((c, i) =>
                            i === idx ? { ...c, value: e.target.value } : c
                          )
                        )
                      }
                      placeholder={t('query.valuePlaceholder')}
                      className="min-w-[200px] flex-1 rounded-lg border border-line bg-surface-muted px-3 py-1.5 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
                    />

                    <button
                      type="button"
                      onClick={() =>
                        setConditions((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded-lg p-1.5 text-ink-muted hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Generated CQL Preview */}
            {generatedCql && (
              <div className="rounded-xl border border-line bg-surface-muted/70 px-3.5 py-2">
                <div className="mb-0.5 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                  {t('query.generatedCql')}
                </div>
                <code className="block break-all font-mono text-xs text-brand">
                  {generatedCql}
                </code>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Results Panel */}
      <div className="min-h-0 flex-1">
        <ResultsPanel
          result={queryResultMap[connId] ?? null}
          error={queryErrorMap[connId] ?? null}
          executing={executing}
        />
      </div>
    </div>
  );
}
