// True in the hosted demo build (`npm run build:demo`): a static page that only builds commands. It cannot reach other hosts or save files.
export const IS_DEMO: boolean = import.meta.env.VITE_DEMO === 'true';

// Defaults used when no .env.local is present (e.g. in the Docker image): rely on PATH, no ffmpeg
// location flag, and the current directory for output.
export const MACOS_DEFAULT_BINARY_PATH: string = import.meta.env.VITE_MACOS_DEFAULT_BINARY_PATH || 'yt-dlp';
export const MACOS_DEFAULT_FFMPEG_PATH: string = import.meta.env.VITE_MACOS_DEFAULT_FFMPEG_PATH || '';
export const MACOS_DEFAULT_OUTPUT_FOLDER: string = import.meta.env.VITE_MACOS_DEFAULT_OUTPUT_FOLDER || '';

export const LINUX_DEFAULT_BINARY_PATH: string = import.meta.env.VITE_LINUX_DEFAULT_BINARY_PATH || 'yt-dlp';
export const LINUX_DEFAULT_FFMPEG_PATH: string = import.meta.env.VITE_LINUX_DEFAULT_FFMPEG_PATH || '';
export const LINUX_DEFAULT_OUTPUT_FOLDER: string = import.meta.env.VITE_LINUX_DEFAULT_OUTPUT_FOLDER || '';

export const WINDOWS_NATIVE_BINARY_PATH: string = import.meta.env.VITE_WINDOWS_NATIVE_BINARY_PATH || 'yt-dlp';
export const WINDOWS_GITBASH_BINARY_PATH: string = import.meta.env.VITE_WINDOWS_GITBASH_BINARY_PATH || 'yt-dlp';
export const WINDOWS_FFMPEG_PATH: string = import.meta.env.VITE_WINDOWS_FFMPEG_PATH || '';
export const WINDOWS_OUTPUT_FOLDER: string = import.meta.env.VITE_WINDOWS_OUTPUT_FOLDER || '';
// ./c/downloads/yt-dlp.exe -x --audio-format mp3 --embed-thumbnail --embed-metadata --ffmpeg-location "C:\ffmpeg\bin\ffmpeg.exe" --output "C:\Users\yourname\Music\%(title)s.%(ext)s" "URL"
export const DEFAULT_OUTPUT_TEMPLATE = '%(title)s.%(ext)s';

export const TOOLTIP_CLASSES =
  'absolute -top-10 left-1/2 transform -translate-x-1/2 px-2 py-1 bg-black text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none';

export const BROWSERS = [
  { value: 'none', label: 'No Cookies (Default)' },
  { value: 'chrome', label: 'Google Chrome' },
  { value: 'safari', label: 'Safari' },
  { value: 'firefox', label: 'Firefox' },
  { value: 'brave', label: 'Brave' },
  { value: 'opera', label: 'Opera' },
  { value: 'edge', label: 'Microsoft Edge' },
];

export type OS = 'windows' | 'mac' | 'linux' | 'unknown';
export type WindowsTerminal = 'native' | 'powershell' | 'wsl' | 'gitbash';

export const getOS = (): OS => {
  if (typeof window !== 'undefined') {
    const platform = window.navigator.platform.toLowerCase();
    if (platform.includes('win')) return 'windows';
    if (platform.includes('mac')) return 'mac';
    if (platform.includes('linux')) return 'linux';
  }
  return 'unknown';
};

export const getDefaultsForOS = (os: OS, terminal: WindowsTerminal = 'native') => {
  if (os === 'windows') {
    let binaryPath = WINDOWS_NATIVE_BINARY_PATH;
    if (terminal === 'wsl' || terminal === 'gitbash') {
      binaryPath = WINDOWS_GITBASH_BINARY_PATH;
    }
    return { binaryPath, ffmpegPath: WINDOWS_FFMPEG_PATH, outputPath: WINDOWS_OUTPUT_FOLDER };
  }
  if (os === 'linux') {
    return { binaryPath: LINUX_DEFAULT_BINARY_PATH, ffmpegPath: LINUX_DEFAULT_FFMPEG_PATH, outputPath: LINUX_DEFAULT_OUTPUT_FOLDER };
  }
  // macOS (and unknown platforms)
  return { binaryPath: MACOS_DEFAULT_BINARY_PATH, ffmpegPath: MACOS_DEFAULT_FFMPEG_PATH, outputPath: MACOS_DEFAULT_OUTPUT_FOLDER };
};

// Gemini model used by the AI Metadata assistant. Not a secret, so it may be overridden at build time.
export const GEMINI_MODEL = import.meta.env.VITE_GEMINI_MODEL || 'gemini-2.5-flash';
