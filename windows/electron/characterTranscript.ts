import { Transcript, TranscriptWord } from '../src/shared/types';

export interface CharacterTimestampPayload {
  text: string;
  characters: Array<{
    text: string;
    start: number;
    end: number;
    segment_id?: number | string;
  }>;
}

/** Convert Fun-ASR char_json timestamps into Editroom word/token timestamps.
 * Token boundaries are inferred by Intl.Segmenter; timing comes from the model's characters.
 */
export function characterTranscriptToWords(payload: unknown, language = 'zh'): Transcript {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('char_json must be an object.');
  const input = payload as Partial<CharacterTimestampPayload>;
  if (typeof input.text !== 'string' || !input.text.trim()) throw new Error('char_json.text must be a non-empty string.');
  if (!Array.isArray(input.characters) || input.characters.length === 0 || input.characters.length > 200_000) {
    throw new Error('char_json.characters must contain 1..200000 entries.');
  }

  let previousStart = -1;
  const chars = input.characters.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || typeof raw.text !== 'string' || !raw.text) {
      throw new Error(`char_json.characters[${index}].text must be a non-empty string.`);
    }
    if (typeof raw.start !== 'number' || !Number.isFinite(raw.start) || typeof raw.end !== 'number' || !Number.isFinite(raw.end)) {
      throw new Error(`char_json.characters[${index}] start/end must be finite numbers.`);
    }
    if (raw.start < 0 || raw.end <= raw.start || raw.start < previousStart) {
      throw new Error(`char_json.characters[${index}] has invalid or non-chronological timestamps.`);
    }
    previousStart = raw.start;
    return { text: raw.text, start: raw.start, end: raw.end, segmentId: raw.segment_id ?? 0 };
  });

  if (chars.map((item) => item.text).join('') !== input.text) {
    throw new Error('char_json.characters text must exactly match char_json.text; refusing an unaligned import.');
  }

  const groups: typeof chars[] = [];
  for (const char of chars) {
    const current = groups[groups.length - 1];
    if (!current || current[current.length - 1].segmentId !== char.segmentId) groups.push([char]);
    else current.push(char);
  }

  const effectiveLanguage = language === 'auto' ? 'zh' : language;
  const segmenter = new Intl.Segmenter(effectiveLanguage, { granularity: 'word' });
  const segments = groups.map((group) => {
    const text = group.map((item) => item.text).join('');
    const offsets: Array<{ start: number; end: number; item: (typeof group)[number] }> = [];
    let offset = 0;
    for (const item of group) {
      offsets.push({ start: offset, end: offset + item.text.length, item });
      offset += item.text.length;
    }

    const words: TranscriptWord[] = [];
    let pendingPrefix = '';
    for (const token of segmenter.segment(text)) {
      const tokenText = token.segment;
      if (!tokenText.trim()) continue;
      const tokenEnd = token.index + tokenText.length;
      const covered = offsets.filter((entry) => entry.end > token.index && entry.start < tokenEnd);
      if (covered.length === 0) continue;
      const start = Math.min(...covered.map((entry) => entry.item.start));
      const end = Math.max(...covered.map((entry) => entry.item.end));

      if (token.isWordLike) {
        words.push({ word: pendingPrefix + tokenText, start, end });
        pendingPrefix = '';
      } else if (words.length > 0) {
        const previous = words[words.length - 1];
        previous.word += tokenText;
        previous.end = Math.max(previous.end, end);
      } else {
        pendingPrefix += tokenText;
      }
    }
    if (words.length === 0) return null;
    if (pendingPrefix) words[words.length - 1].word += pendingPrefix;
    return {
      start: group[0].start,
      end: group[group.length - 1].end,
      text,
      words,
    };
  }).filter((segment): segment is NonNullable<typeof segment> => segment !== null);

  if (segments.length === 0) throw new Error('char_json contains no word-like text to import.');
  return { language: effectiveLanguage, segments };
}
