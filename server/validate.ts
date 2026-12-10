import type { YtDlpOptions } from '../lib/args.ts';

export class ValidationError extends Error {}

const bool = (v: unknown, name: string): boolean => {
  if (v === undefined) return false;
  if (typeof v !== 'boolean') throw new ValidationError(`${name} must be a boolean`);
  return v;
};

/** Output templates are joined to the download directory, so they must stay inside it. */
export const isSafeTemplate = (t: string): boolean =>
  t.length > 0 && t.length <= 300 && !/[\0\r\n]/.test(t) && !/^[\\/]/.test(t) && !/^[A-Za-z]:/.test(t) && !t.split(/[\\/]/).includes('..');

export const parseRunRequest = (body: unknown): YtDlpOptions => {
  if (typeof body !== 'object' || body === null) throw new ValidationError('Body must be a JSON object');
  const b = body as Record<string, unknown>;

  if (typeof b.url !== 'string') throw new ValidationError('url is required');
  let parsed: URL;
  try {
    parsed = new URL(b.url.trim());
  } catch {
    throw new ValidationError('url is not a valid URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new ValidationError('url must be http or https');
  if (b.url.length > 2048) throw new ValidationError('url is too long');

  const template = b.outputTemplate === undefined ? '%(title)s.%(ext)s' : b.outputTemplate;
  if (typeof template !== 'string' || !isSafeTemplate(template)) {
    throw new ValidationError('outputTemplate must be a relative path without ".."');
  }

  return {
    url: b.url.trim(),
    isAudioOnly: bool(b.isAudioOnly, 'isAudioOnly'),
    embedMetadata: bool(b.embedMetadata, 'embedMetadata'),
    embedThumbnail: bool(b.embedThumbnail, 'embedThumbnail'),
    stripUrlParams: bool(b.stripUrlParams, 'stripUrlParams'),
    listFormats: bool(b.listFormats, 'listFormats'),
    useQuickJS: bool(b.useQuickJS, 'useQuickJS'),
    enableRemoteSolvers: bool(b.enableRemoteSolvers, 'enableRemoteSolvers'),
    outputTemplate: template,
  };
};
