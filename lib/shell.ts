import type { OS, WindowsTerminal } from '../constants';

export type ShellKind = 'posix' | 'cmd' | 'powershell';

export class ShellQuoteError extends Error {}

/** Which shell syntax the generated command must follow. */
export const getShellKind = (os: OS, terminal: WindowsTerminal): ShellKind => {
  if (os !== 'windows') return 'posix';
  if (terminal === 'powershell') return 'powershell';
  if (terminal === 'native') return 'cmd';
  return 'posix'; // wsl, gitbash
};

const SAFE_BARE = /^[A-Za-z0-9_@+=:,./\\-]+$/;

/**
 * Quote a single argument so the shell treats it as one literal word.
 * Throws ShellQuoteError for input that cannot be quoted safely.
 */
export const quoteArg = (value: string, shell: ShellKind): string => {
  if (/[\0\r\n]/.test(value)) {
    throw new ShellQuoteError('Value contains a line break or control character.');
  }
  switch (shell) {
    case 'posix':
      return `'${value.replace(/'/g, `'\\''`)}'`;
    case 'powershell':
      // PowerShell also treats curly single quotes as quote characters.
      return `'${value.replace(/['‘’‚‛]/g, (c) => c + c)}'`;
    case 'cmd':
      // cmd.exe has no reliable way to escape a double quote inside quotes.
      if (value.includes('"')) {
        throw new ShellQuoteError('Double quotes cannot be used safely in cmd.exe. Remove them or pick another terminal.');
      }
      return `"${value}"`;
  }
};

/** Quote a program path or name for use in command position. */
export const quoteProgram = (value: string, shell: ShellKind): string => {
  const quoted = SAFE_BARE.test(value) && !value.startsWith('-') ? value : quoteArg(value, shell);
  // PowerShell needs the call operator to run a quoted path.
  return shell === 'powershell' && quoted !== value ? `& ${quoted}` : quoted;
};
