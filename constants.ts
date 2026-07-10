export const MACOS_DEFAULT_BINARY_PATH = '/Users/yourname/opt/anaconda3/envs/tartube/bin/yt-dlp';
export const MACOS_DEFAULT_FFMPEG_PATH = '/usr/local/bin/ffmpeg';
export const MACOS_DEFAULT_OUTPUT_FOLDER = '/Users/yourname';

export const WINDOWS_NATIVE_BINARY_PATH = 'C:\\downloads\\yt-dlp.exe';
export const WINDOWS_GITBASH_BINARY_PATH = './c/downloads/yt-dlp.exe';
export const WINDOWS_FFMPEG_PATH = 'C:\\ffmpeg\\bin\\ffmpeg.exe';
export const WINDOWS_OUTPUT_FOLDER = 'C:\\Users\\Yourname\\Music\\';
// ./c/downloads/yt-dlp.exe -x --audio-format mp3 --embed-thumbnail --embed-metadata --ffmpeg-location "C:\ffmpeg\bin\ffmpeg.exe" --output "C:\Users\yourname\Music\%(title)s.%(ext)s" "URL"
export const DEFAULT_OUTPUT_TEMPLATE = '%(title)s.%(ext)s';

export const TOOLTIP_CLASSES = "absolute -top-10 left-1/2 transform -translate-x-1/2 px-2 py-1 bg-black text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none";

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
  // Default to macOS/Linux paths
  return { binaryPath: MACOS_DEFAULT_BINARY_PATH, ffmpegPath: MACOS_DEFAULT_FFMPEG_PATH, outputPath: MACOS_DEFAULT_OUTPUT_FOLDER };
};