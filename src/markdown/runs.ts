// Short kept runs (spec D29). A kept run of one or two words between two larger
// edits is usually a coincidence ("the", "of"), not a kept phrase. Block
// pairing does not count it as kept, and word marks show it inside the edit.
import type { ChangeObject } from "diff";

/** Kept runs of at most this many words can join the edits around them. */
export const MAX_JOINED_WORDS = 2;

/** A kept run (`equal`), or an edit: the removed and added items between two kept runs. */
export type Group<T> = { equal: boolean; old: T[]; new: T[] };

/** Groups the changes of `diffArrays(a, b)` into kept runs and edits. */
export function groupChanges<T>(a: T[], b: T[], changes: ChangeObject<T[]>[]): Group<T>[] {
  const out: Group<T>[] = [];
  let i = 0;
  let j = 0;
  for (const c of changes) {
    const n = c.count;
    if (!c.added && !c.removed) {
      out.push({ equal: true, old: a.slice(i, i + n), new: b.slice(j, j + n) });
      i += n;
      j += n;
      continue;
    }
    let edit = out[out.length - 1];
    if (!edit || edit.equal) {
      edit = { equal: false, old: [], new: [] };
      out.push(edit);
    }
    if (c.removed) {
      edit.old.push(...a.slice(i, i + n));
      i += n;
    } else {
      edit.new.push(...b.slice(j, j + n));
      j += n;
    }
  }
  return out;
}

/**
 * Joins each kept run of at most MAX_JOINED_WORDS words into the edits around
 * it when both edits have more words than the run. Kept runs at the start and
 * the end of a text stay kept.
 */
export function joinShortRuns<T>(groups: Group<T>[], words: (items: T[]) => number): Group<T>[] {
  const out = groups.map((g) => ({ equal: g.equal, old: [...g.old], new: [...g.new] }));
  const size = (g: Group<T>) => Math.max(words(g.old), words(g.new));
  let i = 1;
  while (i < out.length - 1) {
    const [p, e, n] = [out[i - 1] as Group<T>, out[i] as Group<T>, out[i + 1] as Group<T>];
    const w = words(e.old);
    if (e.equal && !p.equal && !n.equal && w <= MAX_JOINED_WORDS && w < size(p) && w < size(n)) {
      out.splice(i - 1, 3, { equal: false, old: [...p.old, ...e.old, ...n.old], new: [...p.new, ...e.new, ...n.new] });
      // The joined edit is larger now, so the kept run before it can join too.
      i = Math.max(1, i - 2);
    } else {
      i++;
    }
  }
  return out;
}
