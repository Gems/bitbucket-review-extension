// Word segmentation shared by block pairing (blocks.ts) and word marks (words.ts).

export type Segment = {
  /** Segment text. A whitespace run is normalized to one space. */
  text: string;
  /** True for words and numbers; false for punctuation and whitespace. */
  wordLike: boolean;
  /** True for a whitespace run. */
  space: boolean;
  /** Offset of the segment in the source text. */
  start: number;
  /** Offset after the segment in the source text. */
  end: number;
};

const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
const SPACE = /^\s+$/u;

/** Splits text into words, punctuation marks, and whitespace runs. */
export function segment(text: string): Segment[] {
  const out: Segment[] = [];
  for (const s of segmenter.segment(text)) {
    const start = s.index;
    const end = start + s.segment.length;
    const space = SPACE.test(s.segment);
    const last = out[out.length - 1];
    if (space && last?.space) {
      last.end = end;
      continue;
    }
    out.push({ text: space ? " " : s.segment, wordLike: s.isWordLike === true, space, start, end });
  }
  return out;
}

/** Returns the word-like segments of a text. */
export function words(text: string): string[] {
  return segment(text)
    .filter((s) => s.wordLike)
    .map((s) => s.text);
}
