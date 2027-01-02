import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  FolderOpen,
  Loader2,
  Plus,
  Server,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import type { ConnectionInput, ConnectionTestResult } from '../../../shared/types';

interface HostNodeEntry {
  id: string;
  host: string;
  port: string;
}

const makeNodeId = () => `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

export function ConnectionModal() {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh-CN';
  const {
    connectionModalOpen,
    editingConnection,
    closeConnectionModal,
    saveConnection,
    connectCluster,
    toast,
  } = useAppStore();

  const [name, setName] = useState('');
  const [nodes, setNodes] = useState<HostNodeEntry[]>([
    { id: makeNodeId(), host: '127.0.0.1', port: '9042' },
  ]);
  const [datacenter, setDatacenter] = useState('datacenter1');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [timeout, setTimeoutVal] = useState('8000');
  const [ssl, setSsl] = useState(false);
  const [sslRejectUnauthorized, setSslRejectUnauthorized] = useState(false);
  const [sslCaPath, setSslCaPath] = useState('');
  const [sslCertPath, setSslCertPath] = useState('');
  const [sslKeyPath, setSslKeyPath] = useState('');
  const [sslKeyPassphrase, setSslKeyPassphrase] = useState('');

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  useEffect(() => {
    if (connectionModalOpen) {
      if (editingConnection) {
        setName(editingConnection.name);
        setNodes(
          editingConnection.nodes.length > 0
            ? editingConnection.nodes.map((n) => ({
                id: makeNodeId(),
                host: n.host,
                port: String(n.port),
              }))
            : [{ id: makeNodeId(), host: '127.0.0.1', port: '9042' }]
        );
        setDatacenter(editingConnection.datacenter || 'datacenter1');
        setUsername(editingConnection.username || '');
        setPassword(editingConnection.password || '');
        setTimeoutVal(String(editingConnection.connectTimeout || 8000));
        setSsl(Boolean(editingConnection.ssl));
        setSslRejectUnauthorized(Boolean(editingConnection.sslRejectUnauthorized));
        setSslCaPath(editingConnection.sslCaPath || '');
        setSslCertPath(editingConnection.sslCertPath || '');
        setSslKeyPath(editingConnection.sslKeyPath || '');
        setSslKeyPassphrase(editingConnection.sslKeyPassphrase || '');
      } else {
        setName('');
        setNodes([{ id: makeNodeId(), host: '127.0.0.1', port: '9042' }]);
        setDatacenter('datacenter1');
        setUsername('');
        setPassword('');
        setTimeoutVal('8000');
        setSsl(false);
        setSslRejectUnauthorized(false);
        setSslCaPath('');
        setSslCertPath('');
        setSslKeyPath('');
        setSslKeyPassphrase('');
      }
      setTestResult(null);
    }
  }, [connectionModalOpen, editingConnection]);

  const getValidNodes = () =>
    nodes
      .map((n) => ({
        host: n.host.trim(),
        port: Math.min(65535, Math.max(1, Number(n.port) || 9042)),
      }))
      .filter((n) => n.host.length > 0);

  const buildInput = (): ConnectionInput => ({
      name: name.trim(),
      nodes: getValidNodes(),
      datacenter: datacenter.trim(),
      username: username.trim() || undefined,
      password: password || undefined,
      connectTimeout: Number(timeout) || 8000,
      ssl,
      sslRejectUnauthorized: ssl ? sslRejectUnauthorized : false,
      sslCaPath: ssl ? sslCaPath.trim() || undefined : undefined,
      sslCertPath: ssl ? sslCertPath.trim() || undefined : undefined,
      sslKeyPath: ssl ? sslKeyPath.trim() || undefined : undefined,
      sslKeyPassphrase: ssl ? sslKeyPassphrase || undefined : undefined,
  });

  const handleAddNode = () => {
    const lastPort = nodes[nodes.length - 1]?.port || '9042';
    setNodes((prev) => [...prev, { id: makeNodeId(), host: '', port: lastPort }]);
  };

  const handleUpdateNode = (id: string, patch: Partial<Pick<HostNodeEntry, 'host' | 'port'>>) => {
    setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  };

  const handleRemoveNode = (id: string) => {
    setNodes((prev) => (prev.length > 1 ? prev.filter((n) => n.id !== id) : prev));
  };

  const handlePickCertFile = async (
    title: string,
    extensions: string[],
    onPicked: (filePath: string) => void
  ) => {
    if (!window.labrador?.pickFile) return;
    const filePath = await window.labrador.pickFile({ title, extensions });
    if (filePath) {
      onPicked(filePath);
    }
  };

  const hasInvalidCertPair = () => {
    if (!ssl) return false;
    const hasCert = Boolean(sslCertPath.trim());
    const hasKey = Boolean(sslKeyPath.trim());
    return (hasCert && !hasKey) || (!hasCert && hasKey);
  };

  const handleTest = async () => {
    if (getValidNodes().length === 0 || !datacenter.trim()) {
      toast('warning', t('connection.validationRequired'));
      return;
    }
    if (hasInvalidCertPair()) {
      toast('warning', t('connection.sslCertPairRequired'));
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      if (!window.labrador) {
        setTestResult({
          ok: false,
          error: 'Electron IPC bridge unavailable in browser preview',
        });
      } else {
        const res = await window.labrador.testConnection(buildInput());
        setTestResult(res);
      }
    } catch (err) {
      setTestResult({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (connectAfter: boolean) => {
    if (!name.trim() || getValidNodes().length === 0 || !datacenter.trim()) {
      toast('warning', t('connection.validationRequired'));
      return;
    }
    if (hasInvalidCertPair()) {
      toast('warning', t('connection.sslCertPairRequired'));
      return;
    }
    setSaving(true);
    try {
      const saved = await saveConnection(buildInput(), editingConnection?.id);
      toast('success', t('connection.savedSuccess'));
      closeConnectionModal();
      if (connectAfter) {
        try {
          await connectCluster(saved.id);
          toast('success', t('connection.connectedSuccess', { name: saved.name }));
        } catch (err) {
          toast(
            'error',
            t('connection.connectFailed', {
              error: err instanceof Error ? err.message : String(err),
            })
          );
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full rounded-xl border border-line bg-surface-muted px-3 py-2 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-brand focus:bg-surface focus:outline-none';

  return (
    <AnimatePresence>
      {connectionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeConnectionModal}
            className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface-elevated shadow-card"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <Server className="h-4.5 w-4.5" />
                </div>
                <h2 className="text-base font-semibold text-ink">
                  {editingConnection
                    ? t('connection.editTitle')
                    : t('connection.addTitle')}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeConnectionModal}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Form */}
            <div className="max-h-[70vh] space-y-4 overflow-y-auto px-6 py-5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                  {t('connection.name')} *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('connection.namePlaceholder')}
                  className={inputClass}
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-ink-secondary">
                    {isZh ? '集群节点（主机地址与端口）*' : 'Cluster Nodes (Host & Port) *'}
                  </label>
                  <button
                    type="button"
                    onClick={handleAddNode}
                    className="flex items-center gap-1 rounded-lg bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand transition-opacity hover:brightness-95"
                  >
                    <Plus className="h-3 w-3" />
                    <span>{isZh ? '添加节点' : 'Add Node'}</span>
                  </button>
                </div>
                <div className="space-y-2 rounded-xl border border-line bg-surface-muted/40 p-2.5">
                  {nodes.map((node) => (
                    <div key={node.id} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={node.host}
                        onChange={(e) => handleUpdateNode(node.id, { host: e.target.value })}
                        placeholder="127.0.0.1"
                        className="min-w-0 flex-1 rounded-xl border border-line bg-surface-muted px-3 py-1.5 font-mono text-xs text-ink placeholder:text-ink-muted transition-colors focus:border-brand focus:bg-surface focus:outline-none"
                      />
                      <span className="shrink-0 font-mono text-xs text-ink-muted">:</span>
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        value={node.port}
                        onChange={(e) => handleUpdateNode(node.id, { port: e.target.value })}
                        placeholder="9042"
                        className="w-20 shrink-0 rounded-xl border border-line bg-surface-muted px-2.5 py-1.5 font-mono text-xs text-ink placeholder:text-ink-muted transition-colors focus:border-brand focus:bg-surface focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={nodes.length <= 1}
                        onClick={() => handleRemoveNode(node.id)}
                        title={isZh ? '删除节点' : 'Remove node'}
                        className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-rose-500/10 hover:text-rose-500 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <p className="mt-1 text-[10px] text-ink-muted">
                  {isZh
                    ? '每个节点独立存储主机与端口（如 10.0.0.1:9042、10.0.0.2:9043），持久化到 connection_nodes 表。'
                    : 'Each node can have its own port (e.g. 10.0.0.1:9042, 10.0.0.2:9043).'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    {t('connection.datacenter')} *
                  </label>
                  <input
                    type="text"
                    value={datacenter}
                    onChange={(e) => setDatacenter(e.target.value)}
                    placeholder={t('connection.datacenterPlaceholder')}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    {t('connection.timeout')}
                  </label>
                  <input
                    type="number"
                    value={timeout}
                    onChange={(e) => setTimeoutVal(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    {t('connection.username')}
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={t('connection.usernamePlaceholder')}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    {t('connection.password')}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('connection.passwordPlaceholder')}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-line bg-surface-muted/60">
                <label className="flex cursor-pointer items-center justify-between px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
                    <ShieldCheck className="h-4 w-4 text-brand" />
                    {t('connection.ssl')}
                  </span>
                  <input
                    type="checkbox"
                    checked={ssl}
                    onChange={(e) => setSsl(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--brand-primary)]"
                  />
                </label>

                {ssl && (
                  <div className="space-y-3 border-t border-line bg-surface/50 px-3.5 py-3">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <div>
                        <span className="block text-xs font-medium text-ink-secondary">
                          {t('connection.sslRejectUnauthorized')}
                        </span>
                        <span className="block text-[10px] text-ink-muted">
                          {t('connection.sslRejectUnauthorizedHint')}
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={sslRejectUnauthorized}
                        onChange={(e) => setSslRejectUnauthorized(e.target.checked)}
                        className="h-4 w-4 shrink-0 rounded accent-[var(--brand-primary)]"
                      />
                    </label>

                    {/* CA Certificate */}
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-ink-secondary">
                        {t('connection.sslCaPath')}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={sslCaPath}
                          onChange={(e) => setSslCaPath(e.target.value)}
                          placeholder={t('connection.sslCaPathPlaceholder')}
                          className="min-w-0 flex-1 rounded-xl border border-line bg-surface-muted px-2.5 py-1.5 font-mono text-[11px] text-ink placeholder:text-ink-muted transition-colors focus:border-brand focus:bg-surface focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handlePickCertFile(
                              t('connection.sslCaPath'),
                              ['pem', 'crt', 'cer', 'ca-bundle'],
                              (filePath) => {
                                setSslCaPath(filePath);
                                setSslRejectUnauthorized(true);
                              }
                            )
                          }
                          className="flex shrink-0 items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink-secondary transition-colors hover:border-brand-border hover:text-brand"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          <span>{t('connection.sslBrowse')}</span>
                        </button>
                        {sslCaPath && (
                          <button
                            type="button"
                            onClick={() => setSslCaPath('')}
                            title={t('connection.sslClear')}
                            className="shrink-0 rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Client Certificate (mTLS) */}
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-ink-secondary">
                        {t('connection.sslCertPath')}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={sslCertPath}
                          onChange={(e) => setSslCertPath(e.target.value)}
                          placeholder={t('connection.sslCertPathPlaceholder')}
                          className="min-w-0 flex-1 rounded-xl border border-line bg-surface-muted px-2.5 py-1.5 font-mono text-[11px] text-ink placeholder:text-ink-muted transition-colors focus:border-brand focus:bg-surface focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handlePickCertFile(
                              t('connection.sslCertPath'),
                              ['pem', 'crt', 'cer'],
                              (filePath) => setSslCertPath(filePath)
                            )
                          }
                          className="flex shrink-0 items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink-secondary transition-colors hover:border-brand-border hover:text-brand"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          <span>{t('connection.sslBrowse')}</span>
                        </button>
                        {sslCertPath && (
                          <button
                            type="button"
                            onClick={() => setSslCertPath('')}
                            title={t('connection.sslClear')}
                            className="shrink-0 rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Client Private Key (mTLS) */}
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-ink-secondary">
                        {t('connection.sslKeyPath')}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={sslKeyPath}
                          onChange={(e) => setSslKeyPath(e.target.value)}
                          placeholder={t('connection.sslKeyPathPlaceholder')}
                          className="min-w-0 flex-1 rounded-xl border border-line bg-surface-muted px-2.5 py-1.5 font-mono text-[11px] text-ink placeholder:text-ink-muted transition-colors focus:border-brand focus:bg-surface focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handlePickCertFile(
                              t('connection.sslKeyPath'),
                              ['key', 'pem'],
                              (filePath) => setSslKeyPath(filePath)
                            )
                          }
                          className="flex shrink-0 items-center gap-1 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink-secondary transition-colors hover:border-brand-border hover:text-brand"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          <span>{t('connection.sslBrowse')}</span>
                        </button>
                        {sslKeyPath && (
                          <button
                            type="button"
                            onClick={() => setSslKeyPath('')}
                            title={t('connection.sslClear')}
                            className="shrink-0 rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Private Key Passphrase */}
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-ink-secondary">
                        {t('connection.sslKeyPassphrase')}
                      </label>
                      <input
                        type="password"
                        value={sslKeyPassphrase}
                        onChange={(e) => setSslKeyPassphrase(e.target.value)}
                        placeholder={t('connection.sslKeyPassphrasePlaceholder')}
                        className="w-full rounded-xl border border-line bg-surface-muted px-2.5 py-1.5 text-[11px] text-ink placeholder:text-ink-muted transition-colors focus:border-brand focus:bg-surface focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {testResult && (
                <div
                  className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                    testResult.ok
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span className="leading-relaxed">
                    {testResult.ok
                      ? t('connection.testSuccess', {
                          latency: testResult.latencyMs ?? 0,
                          keyspaces: testResult.keyspaceCount ?? 0,
                          hosts: testResult.hostCount ?? 1,
                        })
                      : t('connection.testFailed', {
                          error: testResult.error || 'Unknown error',
                        })}
                  </span>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-line bg-surface-muted/40 px-6 py-3.5">
              <button
                type="button"
                disabled={testing}
                onClick={handleTest}
                className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors hover:border-brand-border hover:text-brand disabled:opacity-60"
              >
                {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {testing ? t('connection.testing') : t('connection.testConnection')}
                </span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeConnectionModal}
                  className="rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(false)}
                  className="rounded-xl border border-brand-border bg-brand-soft px-3.5 py-2 text-xs font-semibold text-brand transition-colors hover:brightness-95"
                >
                  {t('common.save')}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(true)}
                  className="btn-brand rounded-xl px-4 py-2 text-xs font-semibold shadow-soft disabled:opacity-60"
                >
                  {t('connection.saveAndConnect')}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
