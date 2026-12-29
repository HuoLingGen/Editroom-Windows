import { describe, expect, it } from 'vitest';
import { validateTranscriptPayload } from '../electron/transcriptValidation';

const validTranscript = {
  language: 'zh',
  segments: [
    {
      start: 1,
      end: 2,
      text: '你好世界。',
      words: [
        { word: '你好', start: 1, end: 1.4 },
        { word: '世界。', start: 1.4, end: 2 },
      ],
    },
  ],
};

describe('validateTranscriptPayload', () => {
  it('accepts chronologically aligned CJK word timestamps', () => {
    expect(validateTranscriptPayload(validTranscript, 5)).toEqual(validTranscript);
  });

  it('rejects segment timestamps beyond the asset duration', () => {
    expect(() => validateTranscriptPayload({ ...validTranscript, segments: [{ ...validTranscript.segments[0], end: 6 }] }, 5))
      .toThrow(/asset duration/);
  });

  it('rejects words outside their parent segment', () => {
    const invalid = structuredClone(validTranscript);
    invalid.segments[0].words[0].start = 0;
    expect(() => validateTranscriptPayload(invalid, 5)).toThrow(/inside the segment/);
  });

  it('rejects non-monotonic word timestamps', () => {
    const invalid = structuredClone(validTranscript);
    invalid.segments[0].words[1].start = 1.1;
    expect(() => validateTranscriptPayload(invalid, 5)).toThrow(/chronological order/);
  });

  it('rejects empty or malformed transcript payloads', () => {
    expect(() => validateTranscriptPayload(null, 5)).toThrow(/object/);
    expect(() => validateTranscriptPayload({ language: 'zh', segments: [] }, 5)).toThrow(/1\.\.50000/);
  });
});
