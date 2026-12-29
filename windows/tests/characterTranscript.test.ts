import { describe, expect, it } from 'vitest';
import { characterTranscriptToWords } from '../electron/characterTranscript';

describe('characterTranscriptToWords', () => {
  it('groups Fun-ASR character timestamps into Chinese words and keeps punctuation', () => {
    const result = characterTranscriptToWords({
      text: '你好，世界。',
      characters: [
        { text: '你', start: 0, end: 0.2, segment_id: 0 },
        { text: '好', start: 0.2, end: 0.4, segment_id: 0 },
        { text: '，', start: 0.4, end: 0.5, segment_id: 0 },
        { text: '世', start: 0.5, end: 0.7, segment_id: 0 },
        { text: '界', start: 0.7, end: 0.9, segment_id: 0 },
        { text: '。', start: 0.9, end: 1, segment_id: 0 },
      ],
    }, 'zh');

    expect(result.segments).toHaveLength(1);
    expect(result.segments[0].text).toBe('你好，世界。');
    expect(result.segments[0].words.map((word) => word.word)).toEqual(['你好，', '世界。']);
    expect(result.segments[0].words[0]).toEqual({ word: '你好，', start: 0, end: 0.5 });
    expect(result.segments[0].words[1]).toEqual({ word: '世界。', start: 0.5, end: 1 });
  });

  it('preserves ASR segment boundaries', () => {
    const result = characterTranscriptToWords({
      text: '你好世界',
      characters: [
        { text: '你', start: 0, end: 0.2, segment_id: 0 },
        { text: '好', start: 0.2, end: 0.4, segment_id: 0 },
        { text: '世', start: 1, end: 1.2, segment_id: 1 },
        { text: '界', start: 1.2, end: 1.4, segment_id: 1 },
      ],
    }, 'zh');
    expect(result.segments).toHaveLength(2);
    expect(result.segments.map((segment) => segment.text)).toEqual(['你好', '世界']);
  });

  it('rejects character arrays that do not exactly align with recognized text', () => {
    expect(() => characterTranscriptToWords({
      text: '你好',
      characters: [{ text: '你', start: 0, end: 0.2 }],
    }, 'zh')).toThrow(/exactly match/);
  });

  it('rejects invalid or non-monotonic character timestamps', () => {
    expect(() => characterTranscriptToWords({
      text: '你好',
      characters: [
        { text: '你', start: 0.3, end: 0.5 },
        { text: '好', start: 0.1, end: 0.4 },
      ],
    }, 'zh')).toThrow(/chronological/);
  });
});
