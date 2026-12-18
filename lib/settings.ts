// Pure settings logic: defaults, validation of stored data, per-target path profiles, (de)serialisation.
// No React and no direct browser globals, so it can be unit tested.
import { BROWSERS, DEFAULT_OUTPUT_TEMPLATE, getDefaultsForOS, type OS, type WindowsTerminal } from '../constants';
import { DEFAULT_EXTRAS } from './args';
import {
  DOWNLOAD_MODES,
  PLAYLIST_MODES,
  THEMES,
  VIDEO_CONTAINERS,
  VIDEO_QUALITIES,
  type AppConfig,
  type PathSettings,
  type Theme,
} from '../types';

// Stored names keep `dl-commander`, the app's name before Housecast: changing them would lose people's saved data.
export const STORAGE_KEY = 'dl-commander-config';
export const API_KEY_STORAGE_KEY = 'dl-commander-api-key';
const LEGACY_OS_KEY = 'dl-commander-os';
const LEGACY_TERMINAL_KEY = 'dl-commander-terminal';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type PathProfiles = Record<string, PathSettings>;

export interface Settings {
  config: AppConfig;
  os: OS;
  terminal: WindowsTerminal;
  /** Paths remembered per target (see profileKey), so switching OS does not lose edits. */
  profiles: PathProfiles;
  /** Persist the API key across browser restarts (localStorage) instead of the tab session only. */
  rememberApiKey: boolean;
}

const OSES: OS[] = ['windows', 'mac', 'linux'];
const TERMINALS: WindowsTerminal[] = ['native', 'powershell', 'wsl', 'gitbash'];

export const profileKey = (os: OS, terminal: WindowsTerminal): string => (os === 'windows' ? `windows:${terminal}` : os);

export const defaultConfig = (os: OS, terminal: WindowsTerminal): AppConfig => ({
  url: '',
  isAudioOnly: true,
  embedMetadata: true,
  embedThumbnail: true,
  stripUrlParams: true,
  listFormats: false,
  ...getDefaultsForOS(os, terminal),
  outputTemplate: DEFAULT_OUTPUT_TEMPLATE,
  cookiesBrowser: 'none',
  useQuickJS: false,
  enableRemoteSolvers: false,
  ...DEFAULT_EXTRAS,
  hasConfirmedInstall: false,
  apiKey: '',
  keepHistory: true,
  theme: 'system',
  downloadMode: 'run',
});

const pathsOf = (c: PathSettings): PathSettings => ({ binaryPath: c.binaryPath, ffmpegPath: c.ffmpegPath, outputPath: c.outputPath });

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Keep only known keys whose stored value has the right type; everything else falls back to the default. */
export const sanitizeConfig = (raw: unknown, defaults: AppConfig): AppConfig => {
  if (!isRecord(raw)) return defaults;
  const out: Record<string, unknown> = { ...defaults };
  for (const key of Object.keys(defaults)) {
    if (typeof raw[key] === typeof (defaults as unknown as Record<string, unknown>)[key]) out[key] = raw[key];
  }
  // Older versions stored a boolean darkMode: keep the look the user had.
  if (typeof raw.theme !== 'string' && typeof raw.darkMode === 'boolean') out.theme = raw.darkMode ? 'dark' : 'vivid';
  if (!THEMES.includes(out.theme as Theme)) out.theme = 'system';
  if (!(DOWNLOAD_MODES as readonly unknown[]).includes(out.downloadMode)) out.downloadMode = 'run';
  if (!BROWSERS.some((b) => b.value === out.cookiesBrowser)) out.cookiesBrowser = 'none';
  if (!(VIDEO_QUALITIES as readonly unknown[]).includes(out.videoQuality)) out.videoQuality = 'best';
  if (!(VIDEO_CONTAINERS as readonly unknown[]).includes(out.videoContainer)) out.videoContainer = 'auto';
  if (!(PLAYLIST_MODES as readonly unknown[]).includes(out.playlistMode)) out.playlistMode = 'default';
  return out as unknown as AppConfig;
};

const sanitizeProfiles = (raw: unknown): PathProfiles => {
  const out: PathProfiles = {};
  if (!isRecord(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (isRecord(value) && ['binaryPath', 'ffmpegPath', 'outputPath'].every((k) => typeof value[k] === 'string')) {
      out[key] = pathsOf(value as unknown as PathSettings);
    }
  }
  return out;
};

const pickOS = (v: unknown, detected: OS): OS => (OSES.includes(v as OS) ? (v as OS) : OSES.includes(detected) ? detected : 'mac');
const pickTerminal = (v: unknown): WindowsTerminal => (TERMINALS.includes(v as WindowsTerminal) ? (v as WindowsTerminal) : 'native');

const safeParse = (text: string | null): unknown => {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const safeGet = (store: KeyValueStore, key: string): string | null => {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
};

export const loadSettings = (local: KeyValueStore, session: KeyValueStore, detectedOS: OS): Settings => {
  const stored = safeParse(safeGet(local, STORAGE_KEY));
  const versioned = isRecord(stored) && stored.version === 2;
  const legacy = isRecord(stored) && !versioned; // pre-profiles format: the config object itself

  const os = pickOS(versioned ? stored.os : safeGet(local, LEGACY_OS_KEY), detectedOS);
  const terminal = pickTerminal(versioned ? stored.terminal : safeGet(local, LEGACY_TERMINAL_KEY));
  const defaults = defaultConfig(os, terminal);

  const profiles = versioned ? sanitizeProfiles(stored.profiles) : {};
  const rawConfig = versioned ? stored.config : legacy ? stored : undefined;
  let config = sanitizeConfig(rawConfig, defaults);
  // Saved paths for this target win over the defaults.
  const saved = profiles[profileKey(os, terminal)];
  if (saved) config = { ...config, ...saved };

  // API key: separate storage so it is not written to the settings blob.
  const legacyKey = legacy && isRecord(stored) && typeof stored.apiKey === 'string' ? stored.apiKey : '';
  const rememberedKey = safeGet(local, API_KEY_STORAGE_KEY);
  const sessionKey = safeGet(session, API_KEY_STORAGE_KEY);
  const rememberApiKey = (versioned && stored.rememberApiKey === true) || (!versioned && legacyKey !== '');
  config = { ...config, apiKey: (rememberApiKey ? rememberedKey || legacyKey : sessionKey) || '' };

  return { config, os, terminal, profiles, rememberApiKey };
};

export const saveSettings = (s: Settings, local: KeyValueStore, session: KeyValueStore): void => {
  const { apiKey, ...config } = s.config;
  const profiles = { ...s.profiles, [profileKey(s.os, s.terminal)]: pathsOf(s.config) };
  try {
    local.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 2, os: s.os, terminal: s.terminal, config, profiles, rememberApiKey: s.rememberApiKey }),
    );
    local.removeItem(LEGACY_OS_KEY);
    local.removeItem(LEGACY_TERMINAL_KEY);
    if (s.rememberApiKey) {
      if (apiKey) local.setItem(API_KEY_STORAGE_KEY, apiKey);
      else local.removeItem(API_KEY_STORAGE_KEY);
      session.removeItem(API_KEY_STORAGE_KEY);
    } else {
      local.removeItem(API_KEY_STORAGE_KEY);
      if (apiKey) session.setItem(API_KEY_STORAGE_KEY, apiKey);
      else session.removeItem(API_KEY_STORAGE_KEY);
    }
  } catch {
    // Storage disabled or full: settings simply do not persist.
  }
};

/** Switch target OS/terminal: remember the current paths, then load that target's saved (or default) paths. */
export const changeTarget = (s: Settings, os: OS, terminal: WindowsTerminal): Settings => {
  const profiles = { ...s.profiles, [profileKey(s.os, s.terminal)]: pathsOf(s.config) };
  const next = profiles[profileKey(os, terminal)] ?? pathsOf(getDefaultsForOS(os, terminal) as PathSettings);
  return { ...s, os, terminal, profiles, config: { ...s.config, ...next } };
};

/** Reset everything for the current target except the URL and the API key. */
export const resetSettings = (s: Settings): Settings => {
  const { [profileKey(s.os, s.terminal)]: _dropped, ...profiles } = s.profiles;
  return { ...s, profiles, config: { ...defaultConfig(s.os, s.terminal), url: s.config.url, apiKey: s.config.apiKey } };
};

export const EXPORT_FORMAT = 'dl-commander-settings';

/** Settings as a shareable JSON string. Never includes the API key or the current URL. */
export const exportSettings = (s: Settings): string => {
  const { apiKey: _key, url: _url, ...config } = s.config;
  const profiles = { ...s.profiles, [profileKey(s.os, s.terminal)]: pathsOf(s.config) };
  return JSON.stringify({ format: EXPORT_FORMAT, version: 1, os: s.os, terminal: s.terminal, config, profiles }, null, 2);
};

/** Apply an exported file on top of the current settings. Throws Error with a readable message on bad input. */
export const importSettings = (text: string, current: Settings): Settings => {
  const raw = safeParse(text);
  if (!isRecord(raw) || raw.format !== EXPORT_FORMAT) throw new Error('This is not a Housecast settings file.');
  const os = pickOS(raw.os, current.os);
  const terminal = pickTerminal(raw.terminal);
  const defaults = { ...defaultConfig(os, terminal), url: current.config.url, apiKey: current.config.apiKey };
  const profiles = sanitizeProfiles(raw.profiles);
  let config = sanitizeConfig(raw.config, defaults);
  config = { ...config, url: current.config.url, apiKey: current.config.apiKey };
  const saved = profiles[profileKey(os, terminal)];
  if (saved) config = { ...config, ...saved };
  return { ...current, os, terminal, profiles, config };
};
