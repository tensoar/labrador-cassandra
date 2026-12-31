import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Loader2,
  Server,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import type { ConnectionInput, ConnectionTestResult } from '../../../shared/types';

export function ConnectionModal() {
  const { t } = useI18n();
  const {
    connectionModalOpen,
    editingConnection,
    closeConnectionModal,
    saveConnection,
    connectCluster,
    toast,
  } = useAppStore();

  const [name, setName] = useState('');
  const [hosts, setHosts] = useState('127.0.0.1');
  const [port, setPort] = useState('9042');
  const [datacenter, setDatacenter] = useState('datacenter1');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [timeout, setTimeoutVal] = useState('8000');
  const [ssl, setSsl] = useState(false);

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  useEffect(() => {
    if (connectionModalOpen) {
      if (editingConnection) {
        setName(editingConnection.name);
        setHosts(editingConnection.hosts);
        setPort(String(editingConnection.port || 9042));
        setDatacenter(editingConnection.datacenter || 'datacenter1');
        setUsername(editingConnection.username || '');
        setPassword(editingConnection.password || '');
        setTimeoutVal(String(editingConnection.connectTimeout || 8000));
        setSsl(Boolean(editingConnection.ssl));
      } else {
        setName('');
        setHosts('127.0.0.1');
        setPort('9042');
        setDatacenter('datacenter1');
        setUsername('');
        setPassword('');
        setTimeoutVal('8000');
        setSsl(false);
      }
      setTestResult(null);
    }
  }, [connectionModalOpen, editingConnection]);

  const buildInput = (): ConnectionInput => ({
    name: name.trim(),
    hosts: hosts.trim(),
    port: Number(port) || 9042,
    datacenter: datacenter.trim(),
    username: username.trim() || undefined,
    password: password || undefined,
    connectTimeout: Number(timeout) || 8000,
    ssl,
  });

  const handleTest = async () => {
    if (!hosts.trim() || !datacenter.trim()) {
      toast('warning', t('connection.validationRequired'));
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
    if (!name.trim() || !hosts.trim() || !datacenter.trim()) {
      toast('warning', t('connection.validationRequired'));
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

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    {t('connection.hosts')} *
                  </label>
                  <input
                    type="text"
                    value={hosts}
                    onChange={(e) => setHosts(e.target.value)}
                    placeholder={t('connection.hostsPlaceholder')}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    {t('connection.port')}
                  </label>
                  <input
                    type="number"
                    value={port}
                    onChange={(e) => setPort(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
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

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5">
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
