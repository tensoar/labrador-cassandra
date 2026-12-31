import React, { createContext, useContext, useMemo } from 'react';
import type { Locale } from '../../shared/types';
import { zh, type TranslationDict } from './zh';
import { en } from './en';

const DICTIONARIES: Record<Locale, TranslationDict> = {
  'zh-CN': zh,
  'en-US': en,
};

function getNestedValue(obj: Record<string, unknown>, keyPath: string): string {
  const parts = keyPath.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return keyPath;
    }
  }
  return typeof current === 'string' ? current : keyPath;
}

interface I18nContextValue {
  locale: Locale;
  t: (key: string, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'zh-CN',
  t: (k) => k,
});

export function I18nProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: React.ReactNode;
}) {
  const value = useMemo<I18nContextValue>(() => {
    const dict = DICTIONARIES[locale] || DICTIONARIES['zh-CN'];
    return {
      locale,
      t: (key, params) => {
        let template = getNestedValue(dict as unknown as Record<string, unknown>, key);
        if (params) {
          Object.entries(params).forEach(([paramKey, paramValue]) => {
            template = template.replace(
              new RegExp(`\\{\\{${paramKey}\\}\\}`, 'g'),
              String(paramValue)
            );
          });
        }
        return template;
      },
    };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
