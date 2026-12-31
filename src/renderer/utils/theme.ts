import type { AppSettings, BrandColorPreset, ThemeMode } from '../../shared/types';

export const BRAND_PRESETS: BrandColorPreset[] = [
  {
    id: 'teal',
    labelKey: 'settings.colorTeal',
    lightPrimary: '#0f766e',
    lightEnd: '#0d9488',
    darkPrimary: '#14b8a6',
    darkEnd: '#0d9488',
  },
  {
    id: 'ocean',
    labelKey: 'settings.colorOcean',
    lightPrimary: '#0369a1',
    lightEnd: '#0284c7',
    darkPrimary: '#38bdf8',
    darkEnd: '#0ea5e9',
  },
  {
    id: 'indigo',
    labelKey: 'settings.colorIndigo',
    lightPrimary: '#4338ca',
    lightEnd: '#6366f1',
    darkPrimary: '#818cf8',
    darkEnd: '#6366f1',
  },
  {
    id: 'violet',
    labelKey: 'settings.colorViolet',
    lightPrimary: '#6d28d9',
    lightEnd: '#8b5cf6',
    darkPrimary: '#a78bfa',
    darkEnd: '#8b5cf6',
  },
  {
    id: 'emerald',
    labelKey: 'settings.colorEmerald',
    lightPrimary: '#047857',
    lightEnd: '#10b981',
    darkPrimary: '#34d399',
    darkEnd: '#10b981',
  },
  {
    id: 'amber',
    labelKey: 'settings.colorAmber',
    lightPrimary: '#b45309',
    lightEnd: '#d97706',
    darkPrimary: '#fbbf24',
    darkEnd: '#f59e0b',
  },
  {
    id: 'rose',
    labelKey: 'settings.colorRose',
    lightPrimary: '#be123c',
    lightEnd: '#e11d48',
    darkPrimary: '#fb7185',
    darkEnd: '#f43f5e',
  },
];

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function adjustHex(hex: string, amount: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const r = clamp(rgb.r + amount);
  const g = clamp(rgb.g + amount);
  const b = clamp(rgb.b + amount);
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

export function resolveBrandPalette(settings: AppSettings, mode: ThemeMode) {
  if (settings.brandPresetId === 'custom') {
    const base =
      mode === 'dark'
        ? settings.customDarkPrimary || '#14b8a6'
        : settings.customLightPrimary || '#0f766e';
    const end = mode === 'dark' ? adjustHex(base, -18) : adjustHex(base, 26);
    const hover = mode === 'dark' ? adjustHex(base, 22) : adjustHex(base, -18);
    const gradient =
      mode === 'dark'
        ? `linear-gradient(135deg, ${end} 0%, ${base} 100%)`
        : `linear-gradient(135deg, ${base} 0%, ${end} 100%)`;
    return { primary: base, hover, gradient };
  }

  const preset =
    BRAND_PRESETS.find((p) => p.id === settings.brandPresetId) || BRAND_PRESETS[0];

  if (mode === 'dark') {
    return {
      primary: preset.darkPrimary,
      hover: adjustHex(preset.darkPrimary, 20),
      gradient: `linear-gradient(135deg, ${preset.darkEnd} 0%, ${preset.darkPrimary} 100%)`,
    };
  }

  return {
    primary: preset.lightPrimary,
    hover: adjustHex(preset.lightPrimary, -16),
    gradient: `linear-gradient(135deg, ${preset.lightPrimary} 0%, ${preset.lightEnd} 100%)`,
  };
}

export function applyThemeVariables(settings: AppSettings): void {
  const root = document.documentElement;
  const mode = settings.themeMode;

  if (mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  const { primary, hover, gradient } = resolveBrandPalette(settings, mode);
  const rgb = hexToRgb(primary) || { r: 15, g: 118, b: 110 };

  root.style.setProperty('--brand-primary', primary);
  root.style.setProperty('--brand-primary-hover', hover);
  root.style.setProperty('--brand-gradient', gradient);
  root.style.setProperty(
    '--brand-primary-soft',
    `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${mode === 'dark' ? 0.16 : 0.1})`
  );
  root.style.setProperty(
    '--brand-primary-border',
    `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${mode === 'dark' ? 0.36 : 0.28})`
  );
  root.style.setProperty(
    '--brand-primary-text',
    mode === 'dark' ? adjustHex(primary, 26) : primary
  );
  root.style.setProperty(
    '--brand-glow',
    `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${mode === 'dark' ? 0.3 : 0.26})`
  );
}

export const CHART_SERIES_COLORS = [
  '#0d9488', // teal
  '#3b82f6', // blue
  '#f59e0b', // amber
  '#ec4899', // pink
  '#8b5cf6', // violet
  '#10b981', // emerald
  '#f97316', // orange
  '#06b6d4', // cyan
  '#ef4444', // red
  '#6366f1', // indigo
];
