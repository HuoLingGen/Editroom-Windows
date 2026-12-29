import { Transcript } from '../src/shared/types';

const MAX_SEGMENTS = 50_000;
const MAX_WORDS = 200_000;

/** Validate untrusted MCP transcript input before attaching it to a media asset. */
export function validateTranscriptPayload(value: unknown, assetDuration: number): Transcript {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('transcript must be an object.');
  const input = value as Record<string, unknown>;
  if (typeof input.language !== 'string' || !input.language.trim() || input.language.length > 64) {
    throw new Error('transcript.language must be a non-empty string of at most 64 characters.');
  }
  if (!Array.isArray(input.segments) || input.segments.length === 0 || input.segments.length > MAX_SEGMENTS) {
    throw new Error(`transcript.segments must contain 1..${MAX_SEGMENTS} entries.`);
  }
  if (!Number.isFinite(assetDuration) || assetDuration <= 0) throw new Error('Asset duration is invalid; cannot validate transcript timestamps.');

  let previousSegmentStart = -1;
  let totalWords = 0;
  const segments = input.segments.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`segments[${index}] must be an object.`);
    const segment = raw as Record<string, unknown>;
    const { start, end } = segment;
    if (typeof start !== 'number' || !Number.isFinite(start) || typeof end !== 'number' || !Number.isFinite(end)) {
      throw new Error(`segments[${index}] start/end must be finite numbers.`);
    }
    if (start < 0 || end <= start || end > assetDuration + 0.05) throw new Error(`segments[${index}] timestamps are outside the asset duration.`);
    if (start < previousSegmentStart) throw new Error(`segments[${index}] is out of chronological order.`);
    previousSegmentStart = start;
    if (typeof segment.text !== 'string' || !segment.text.trim() || segment.text.length > 20_000) {
      throw new Error(`segments[${index}].text must be a non-empty string of at most 20000 characters.`);
    }
    if (!Array.isArray(segment.words)) throw new Error(`segments[${index}].words must be an array.`);
    totalWords += segment.words.length;
    if (totalWords > MAX_WORDS) throw new Error(`Transcript exceeds ${MAX_WORDS} words.`);
    let previousWordStart = start - 1;
    const words = segment.words.map((rawWord, wordIndex) => {
      if (!rawWord || typeof rawWord !== 'object' || Array.isArray(rawWord)) throw new Error(`segments[${index}].words[${wordIndex}] must be an object.`);
      const word = rawWord as Record<string, unknown>;
      if (typeof word.word !== 'string' || !word.word.trim() || word.word.length > 500) throw new Error(`segments[${index}].words[${wordIndex}].word must be a non-empty string.`);
      if (typeof word.start !== 'number' || !Number.isFinite(word.start) || typeof word.end !== 'number' || !Number.isFinite(word.end)) {
        throw new Error(`segments[${index}].words[${wordIndex}] start/end must be finite numbers.`);
      }
      if (word.start < start - 0.05 || word.end <= word.start || word.end > end + 0.05) throw new Error(`segments[${index}].words[${wordIndex}] timestamps must be inside the segment.`);
      if (word.start < previousWordStart) throw new Error(`segments[${index}].words[${wordIndex}] is out of chronological order.`);
      previousWordStart = word.start;
      return { word: word.word, start: word.start, end: word.end };
    });
    return { start, end, text: segment.text, words };
  });
  if (totalWords === 0) throw new Error('Transcript must contain at least one timestamped word.');
  return { language: input.language, segments };
}
