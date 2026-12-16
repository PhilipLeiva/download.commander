import type { IncomingMessage } from 'node:http';

export const readJson = (req: IncomingMessage, limit = 16_384): Promise<unknown> =>
  new Promise((ok, fail) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        fail(new Error('Request too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        ok(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        fail(new Error('Invalid JSON'));
      }
    });
    req.on('error', fail);
  });

/** The raw body of a request, refused if it is longer than `limit` bytes. */
export const readBytes = (req: IncomingMessage, limit: number): Promise<Buffer> =>
  new Promise((ok, fail) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        fail(new Error('That picture is too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => ok(Buffer.concat(chunks)));
    req.on('error', fail);
  });
