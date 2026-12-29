import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { transcribeWithFunAsr } from '../electron/funAsrClient';

const tempFiles: string[] = [];
const originalFetch = globalThis.fetch;

function makeAudioFile(): string {
  const file = path.join(os.tmpdir(), `editroom-funasr-${Date.now()}.wav`);
  fs.writeFileSync(file, Buffer.from('synthetic-audio-data'));
  tempFiles.push(file);
  return file;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const file of tempFiles.splice(0)) fs.rmSync(file, { force: true });
  vi.restoreAllMocks();
});

describe('transcribeWithFunAsr', () => {
  it('streams multipart char_json to the fixed loopback endpoint', async () => {
    const payload = { text: '你好', characters: [
      { text: '你', start: 0, end: 0.2 },
      { text: '好', start: 0.2, end: 0.4 },
    ] };
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('http://127.0.0.1:8765/v1/audio/transcriptions');
      expect(init?.headers).toMatchObject({ 'Content-Type': expect.stringContaining('multipart/form-data') });
      const reader = (init?.body as ReadableStream<Uint8Array>).getReader();
      const chunks: Uint8Array[] = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
      }
      const requestBody = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8');
      expect(requestBody).toContain('name="file"');
      expect(requestBody).toContain('name="response_format"\r\n\r\nchar_json');
      expect(requestBody).toContain('name="language"\r\n\r\nzh');
      expect(requestBody).toContain('synthetic-audio-data');
      return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await transcribeWithFunAsr(makeAudioFile(), 'zh');
    expect(result).toEqual(payload);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('rejects an empty input file before making a request', async () => {
    const file = path.join(os.tmpdir(), `editroom-funasr-empty-${Date.now()}.wav`);
    fs.writeFileSync(file, Buffer.alloc(0));
    tempFiles.push(file);
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as typeof fetch;
    await expect(transcribeWithFunAsr(file, 'zh')).rejects.toThrow(/between 1 byte and 1 GiB/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
