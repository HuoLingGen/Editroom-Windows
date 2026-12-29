import fs from 'node:fs';
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import { CharacterTimestampPayload } from './characterTranscript';

const execFileAsync = promisify(execFile);

const FUNASR_TRANSCRIPTION_URL = 'http://127.0.0.1:8765/v1/audio/transcriptions';
const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 100 * 1024 * 1024;

function multipartField(boundary: string, name: string, value: string): Buffer {
  return Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`, 'utf8');
}

/** Stream a local asset to the fixed loopback Fun-ASR service; never accepts a remote URL. */
export async function transcribeWithFunAsr(filePath: string, language = 'auto'): Promise<CharacterTimestampPayload> {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) throw new Error('Fun-ASR input must be a regular file.');
  if (stat.size <= 0 || stat.size > MAX_UPLOAD_BYTES) throw new Error('Fun-ASR input must be between 1 byte and 1 GiB.');

  const boundary = `----EditroomFunASR${crypto.randomUUID().replace(/-/g, '')}`;
  const safeFilename = path.basename(filePath).replace(/["\r\n]/g, '_');
  const fileHeader = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${safeFilename}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
    'utf8'
  );
  const fileTrailer = Buffer.from('\r\n', 'utf8');
  const fields = [
    multipartField(boundary, 'model', 'whisper-1'),
    ...(language && language !== 'auto' ? [multipartField(boundary, 'language', language)] : []),
    multipartField(boundary, 'response_format', 'char_json'),
    multipartField(boundary, 'temperature', '0'),
  ];
  const closing = Buffer.from(`--${boundary}--\r\n`, 'utf8');
  const contentLength = fileHeader.length + stat.size + fileTrailer.length + fields.reduce((sum, field) => sum + field.length, 0) + closing.length;

  async function* body(): AsyncGenerator<Buffer> {
    yield fileHeader;
    for await (const chunk of fs.createReadStream(filePath)) yield Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    yield fileTrailer;
    for (const field of fields) yield field;
    yield closing;
  }

  const response = await fetch(FUNASR_TRANSCRIPTION_URL, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': String(contentLength),
    },
    body: Readable.toWeb(Readable.from(body())) as ReadableStream<Uint8Array>,
    // Node fetch requires duplex for a streaming request body.
    duplex: 'half',
    signal: AbortSignal.timeout(30 * 60 * 1000),
  } as RequestInit & { duplex: 'half' });

  const chunks: Buffer[] = [];
  let responseBytes = 0;
  if (response.body) {
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      responseBytes += chunk.length;
      if (responseBytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error('Fun-ASR response exceeded 100 MiB.');
      }
      chunks.push(chunk);
    }
  }
  const responseText = Buffer.concat(chunks).toString('utf8');
  if (!response.ok) throw new Error(`Fun-ASR returned HTTP ${response.status}: ${responseText.slice(0, 2000)}`);

  let parsed: unknown;
  try {
    parsed = JSON.parse(responseText);
  } catch {
    throw new Error(`Fun-ASR returned invalid JSON: ${responseText.slice(0, 1000)}`);
  }
  return parsed as CharacterTimestampPayload;
}

/** Extract audio with the configured FFmpeg binary, then submit a stable 16 kHz mono WAV. */
export async function transcribeMediaWithFunAsr(filePath: string, ffmpegPath: string, language = 'auto'): Promise<CharacterTimestampPayload> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'editroom-funasr-'));
  const wavPath = path.join(tempDir, 'audio.wav');
  try {
    await execFileAsync(ffmpegPath, ['-y', '-i', filePath, '-vn', '-ac', '1', '-ar', '16000', '-f', 'wav', wavPath], {
      timeout: 30 * 60 * 1000,
      maxBuffer: 16 * 1024 * 1024,
    });
    return await transcribeWithFunAsr(wavPath, language);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}
