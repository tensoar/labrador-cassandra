import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, FolderOpen, Languages, Moon, Palette, Sliders, Sun, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { BRAND_PRESETS } from '../../utils/theme';

export function SettingsModal() {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh-CN';
  const [defaultTabsDir, setDefaultTabsDir] = useState('');
  const {
    settings,
    settingsModalOpen,
    setSettingsModalOpen,
    updateSettings,
    toast,
  } = useAppStore();

  useEffect(() => {
    if (!settingsModalOpen || !window.labrador) return;
    void window.labrador.getDefaultCqlTabsDir().then((dir) => {
      if (dir) setDefaultTabsDir(dir);
    });
  }, [settingsModalOpen]);

  const handlePickTabsDir = async () => {
    if (!window.labrador) return;
    const chosen = await window.labrador.pickDirectory(
      settings.cqlTabsDir || defaultTabsDir || undefined
    );
    if (chosen) {
      await updateSettings({ cqlTabsDir: chosen });
      toast('success', t('settings.saved'));
    }
  };

  const handleResetDefaultTeal = async () => {
    await updateSettings({
      brandPresetId: 'teal',
      customLightPrimary: '#0f766e',
      customDarkPrimary: '#14b8a6',
    });
    toast('success', t('settings.saved'));
  };

  return (
    <AnimatePresence>
      {settingsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSettingsModalOpen(false)}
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
                  <Palette className="h-4.5 w-4.5" />
                </div>
                <h2 className="text-base font-semibold text-ink">
                  {t('settings.title')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSettingsModalOpen(false)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="max-h-[72vh] space-y-6 overflow-y-auto px-6 py-5">
              {/* Theme Mode */}
              <div>
                <label className="mb-2 block text-xs font-semibold text-ink-secondary">
                  {t('settings.appearance')}
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => updateSettings({ themeMode: 'light' })}
                    className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium transition-all ${
                      settings.themeMode === 'light'
                        ? 'border-brand bg-brand-soft text-brand ring-1 ring-brand-border'
                        : 'border-line bg-surface-muted/50 text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <Sun className="h-4 w-4" />
                    <span>{t('settings.lightMode')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ themeMode: 'dark' })}
                    className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium transition-all ${
                      settings.themeMode === 'dark'
                        ? 'border-brand bg-brand-soft text-brand ring-1 ring-brand-border'
                        : 'border-line bg-surface-muted/50 text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <Moon className="h-4 w-4" />
                    <span>{t('settings.darkMode')}</span>
                  </button>
                </div>
              </div>

              {/* Brand Accent Colors */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold text-ink-secondary">
                    {t('settings.brandColor')}
                  </label>
                  <button
                    type="button"
                    onClick={handleResetDefaultTeal}
                    className="text-[11px] font-medium text-brand hover:underline"
                  >
                    {t('common.reset')}
                  </button>
                </div>
                <p className="mb-3 text-[11px] text-ink-muted">
                  {t('settings.brandColorDesc')}
                </p>

                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                  {BRAND_PRESETS.map((preset) => {
                    const active = settings.brandPresetId === preset.id;
                    const grad =
                      settings.themeMode === 'dark'
                        ? `linear-gradient(135deg, ${preset.darkEnd} 0%, ${preset.darkPrimary} 100%)`
                        : `linear-gradient(135deg, ${preset.lightPrimary} 0%, ${preset.lightEnd} 100%)`;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => updateSettings({ brandPresetId: preset.id })}
                        title={t(preset.labelKey)}
                        className={`flex flex-col items-center gap-1.5 rounded-xl border p-2 transition-all ${
                          active
                            ? 'border-brand bg-brand-soft'
                            : 'border-line bg-surface-muted/40 hover:border-line-strong'
                        }`}
                      >
                        <span
                          className="flex h-7 w-7 items-center justify-center rounded-full text-white shadow-soft"
                          style={{ backgroundImage: grad }}
                        >
                          {active && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <span className="max-w-full truncate text-[10px] font-medium text-ink-secondary">
                          {t(preset.labelKey).split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Hex Inputs */}
                <div className="mt-3 rounded-xl border border-line bg-surface-muted/40 p-3.5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-xs font-medium text-ink">
                      {t('settings.customColor')}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          brandPresetId: 'custom',
                          customLightPrimary: settings.customLightPrimary || '#0f766e',
                          customDarkPrimary: settings.customDarkPrimary || '#14b8a6',
                        })
                      }
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                        settings.brandPresetId === 'custom'
                          ? 'bg-brand text-white'
                          : 'bg-surface text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {settings.brandPresetId === 'custom' ? t('common.all') : t('common.confirm')}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs">
                      <span className="text-ink-secondary">
                        {t('settings.lightPrimary')}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-ink-muted">
                          {settings.customLightPrimary || '#0f766e'}
                        </span>
                        <input
                          type="color"
                          value={settings.customLightPrimary || '#0f766e'}
                          onChange={(e) =>
                            updateSettings({
                              brandPresetId: 'custom',
                              customLightPrimary: e.target.value,
                            })
                          }
                          className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                      </div>
                    </label>
                    <label className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs">
                      <span className="text-ink-secondary">
                        {t('settings.darkPrimary')}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-ink-muted">
                          {settings.customDarkPrimary || '#14b8a6'}
                        </span>
                        <input
                          type="color"
                          value={settings.customDarkPrimary || '#14b8a6'}
                          onChange={(e) =>
                            updateSettings({
                              brandPresetId: 'custom',
                              customDarkPrimary: e.target.value,
                            })
                          }
                          className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                      </div>
                    </label>
                  </div>
                </div>
              </div>

              {/* Language */}
              <div>
                <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                  <Languages className="h-3.5 w-3.5" />
                  <span>{t('settings.language')}</span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { id: 'zh-CN' as const, label: '简体中文（默认）' },
                    { id: 'en-US' as const, label: 'English' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updateSettings({ locale: item.id })}
                      className={`rounded-xl border px-4 py-2.5 text-xs font-medium transition-all ${
                        settings.locale === item.id
                          ? 'border-brand bg-brand-soft text-brand ring-1 ring-brand-border'
                          : 'border-line bg-surface-muted/50 text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Editor & Table */}
              <div>
                <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
                  <Sliders className="h-3.5 w-3.5" />
                  <span>{t('settings.editor')}</span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                    <div className="mb-1.5 flex items-center justify-between text-xs text-ink-secondary">
                      <span>{t('settings.editorFontSize')}</span>
                      <span className="font-mono font-semibold text-brand">
                        {settings.editorFontSize}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={12}
                      max={20}
                      value={settings.editorFontSize}
                      onChange={(e) =>
                        updateSettings({ editorFontSize: Number(e.target.value) })
                      }
                      className="w-full accent-[var(--brand-primary)]"
                    />
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-3">
                    <div className="mb-1.5 text-xs text-ink-secondary">
                      {t('settings.defaultPageSize')}
                    </div>
                    <select
                      value={settings.defaultPageSize}
                      onChange={(e) =>
                        updateSettings({ defaultPageSize: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
                    >
                      {[20, 50, 100, 200, 500].map((size) => (
                        <option key={size} value={size}>
                          {size} {t('common.rows')}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Max History Per Connection */}
                <div className="mt-3 rounded-xl border border-line bg-surface-muted/40 p-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs text-ink-secondary">
                    <span className="font-medium">
                      {t('settings.maxHistoryPerConnection')}
                    </span>
                    <input
                      type="number"
                      min={50}
                      max={20000}
                      step={100}
                      value={settings.maxHistoryPerConnection ?? 2000}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        if (!Number.isFinite(raw)) return;
                        void updateSettings({
                          maxHistoryPerConnection: Math.min(20000, Math.max(50, Math.round(raw))),
                        });
                      }}
                      className="w-24 rounded-lg border border-line bg-surface px-2.5 py-1 text-right font-mono text-xs text-ink focus:border-brand focus:outline-none"
                    />
                  </div>
                  <p className="text-[10px] text-ink-muted">
                    {t('settings.maxHistoryPerConnectionHint')}
                  </p>
                </div>

                {/* Auto-load size_estimates toggle */}
                <div className="mt-3 rounded-xl border border-line bg-surface-muted/40 p-3">
                  <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-ink-secondary">
                    <span className="font-medium">
                      {t('settings.loadSizeEstimatesOnConnect')}
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.loadSizeEstimatesOnConnect !== false}
                      onChange={(e) =>
                        void updateSettings({
                          loadSizeEstimatesOnConnect: e.target.checked,
                        })
                      }
                      className="h-4 w-4 shrink-0 rounded accent-[var(--brand-primary)]"
                    />
                  </label>
                  <p className="mt-1.5 text-[10px] text-ink-muted">
                    {t('settings.loadSizeEstimatesOnConnectHint')}
                  </p>
                </div>

                {/* CQL Tabs Save Directory */}
                <div className="mt-3 rounded-xl border border-line bg-surface-muted/40 p-3">
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-ink-secondary">
                    <span className="font-medium">
                      {isZh ? 'CQL 标签页保存目录' : 'CQL Tabs Save Directory'}
                    </span>
                    {settings.cqlTabsDir && (
                      <button
                        type="button"
                        onClick={() => void updateSettings({ cqlTabsDir: '' })}
                        className="text-[11px] font-medium text-brand hover:underline"
                      >
                        {isZh ? '恢复默认' : 'Reset Default'}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={settings.cqlTabsDir || defaultTabsDir}
                      placeholder={
                        isZh ? '默认保存在应用数据目录' : 'Default app data directory'
                      }
                      className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-[11px] text-ink-secondary focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handlePickTabsDir()}
                      className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-brand-border hover:text-brand"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-brand" />
                      <span>{isZh ? '选择目录' : 'Browse'}</span>
                    </button>
                  </div>
                  <p className="mt-1.5 text-[10px] text-ink-muted">
                    {isZh
                      ? '按连接保存为 JSON 文件，下次打开该连接时自动恢复全部 CQL 标签页。'
                      : 'Saved per connection as JSON and auto-restored on next connect.'}
                  </p>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex justify-end border-t border-line bg-surface-muted/40 px-6 py-3.5">
              <button
                type="button"
                onClick={() => setSettingsModalOpen(false)}
                className="btn-brand rounded-xl px-5 py-2 text-xs font-semibold shadow-soft"
              >
                {t('common.close')}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
