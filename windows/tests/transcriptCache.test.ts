import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readTranscriptCache } from '../electron/transcribe';

const tempDirs: string[] = [];

function makeCache(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'editroom-transcript-cache-test-'));
  tempDirs.push(dir);
  const file = path.join(dir, 'cached.json');
  fs.writeFileSync(file, JSON.stringify({ language: 'zh', segments: [] }), 'utf8');
  return file;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('readTranscriptCache', () => {
  it('returns an existing cached transcript by default', () => {
    expect(readTranscriptCache(makeCache())?.language).toBe('zh');
  });

  it('bypasses an existing cache when force refresh is requested', () => {
    expect(readTranscriptCache(makeCache(), true)).toBeNull();
  });

  it('returns null for a missing or malformed cache', () => {
    const file = makeCache();
    fs.writeFileSync(file, '{broken', 'utf8');
    expect(readTranscriptCache(file)).toBeNull();
    expect(readTranscriptCache(file + '.missing')).toBeNull();
  });
});
