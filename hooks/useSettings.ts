import { useCallback, useEffect, useState } from 'react';
import { getOS, type OS, type WindowsTerminal } from '../constants';
import {
  changeTarget,
  exportSettings,
  importSettings,
  loadSettings,
  resetSettings,
  saveSettings,
  type KeyValueStore,
  type Settings,
} from '../lib/settings';
import type { AppConfig } from '../types';

const memoryStore = (): KeyValueStore => {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};

/** Browser storage if it is usable, otherwise an in-memory fallback (e.g. storage blocked). */
const browserStore = (name: 'localStorage' | 'sessionStorage'): KeyValueStore => {
  try {
    const store = window[name];
    store.getItem('dl-commander-probe');
    return store;
  } catch {
    return memoryStore();
  }
};

export const useSettings = () => {
  const [stores] = useState(() => ({ local: browserStore('localStorage'), session: browserStore('sessionStorage') }));
  const [settings, setSettings] = useState<Settings>(() => loadSettings(stores.local, stores.session, getOS()));

  useEffect(() => saveSettings(settings, stores.local, stores.session), [settings, stores]);

  const updateConfig = useCallback(<K extends keyof AppConfig>(key: K, value: AppConfig[K]) => {
    setSettings((s) => ({ ...s, config: { ...s.config, [key]: value } }));
  }, []);
  const setTarget = useCallback((os: OS, terminal: WindowsTerminal) => setSettings((s) => changeTarget(s, os, terminal)), []);
  const reset = useCallback(() => setSettings((s) => resetSettings(s)), []);
  const setRememberApiKey = useCallback((remember: boolean) => setSettings((s) => ({ ...s, rememberApiKey: remember })), []);

  /** Returns an error message, or null on success. */
  const importFrom = useCallback(
    (text: string): string | null => {
      try {
        setSettings(importSettings(text, settings));
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : 'Could not read that file.';
      }
    },
    [settings],
  );
  const exportText = useCallback(() => exportSettings(settings), [settings]);

  return { importFrom, exportText, settings, config: settings.config, updateConfig, setTarget, reset, setRememberApiKey };
};
