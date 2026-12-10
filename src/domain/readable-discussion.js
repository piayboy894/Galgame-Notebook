import { discussionOutline, exitName } from "./discussion.js";

const joinRows = (rows) => rows.join("\n\n");
const encoder = new TextEncoder();
const bytes = (text) => encoder.encode(text).length;
const numberRows = (chunks) =>
  chunks
    .map((text, i) => {
      const prefix = i + 1 + ". ";
      return (
        prefix + text.replace(/\n(?=.)/g, "\n" + " ".repeat(prefix.length))
      );
    })
    .join("\n\n");

// Keep each referenced original in place. Ranges count whole script entries,
// so a choice, its destinations and its nested lines always travel together.
function reuse(entry, original, number) {
  const { chunks, keys } = entry;
  let head = 0,
    tail = 0;
  const source = original.keys,
    limit = Math.min(source.length, chunks.length);
  while (head < limit && keys[head] === source[head]) head++;
  const label = "沿用本场对白 " + number;
  if (head === source.length && head === chunks.length) return label;
  while (tail < limit - head && keys.at(-tail - 1) === source.at(-tail - 1))
    tail++;
  let variant = null;
  if (chunks.length === source.length) {
    const edits = chunks.flatMap((chunk, i) =>
      keys[i] === source[i] ? [] : ["第 " + (i + 1) + " 条改为\n\n" + chunk],
    );
    if (edits.length < chunks.length)
      variant = joinRows([label + "，仅改以下条目", ...edits]);
  }
  if (!head && !tail) return variant;
  const range = (first, last) =>
    label + " 第 " + (first === last ? first : first + "–" + last) + " 条";
  const ranges = joinRows([
    ...(head ? [range(1, head)] : []),
    ...chunks.slice(head, chunks.length - tail),
    ...(tail ? [range(source.length - tail + 1, source.length)] : []),
  ]);
  return variant && bytes(variant) < bytes(ranges) ? variant : ranges;
}

function responseBodies(outline, renderRow) {
  const rowKeys = new Map();
  const bodies = new Map(),
    exact = new Map(),
    starts = new Map(),
    ends = new Map();
  let nextNumber = 1,
    previousFull;
  for (const { rows, reply, kind } of outline) {
    if (["topic", "statement", "common"].includes(kind)) previousFull = null;
    if (!rows) continue;
    const chunks = rows.map(renderRow);
    // Copied rows get fresh node IDs. Keep speaker, glossary, branch destinations,
    // stage directions and nested option content in the equality comparison.
    const keys = rows.map((row) => {
      const structure = JSON.stringify(row, (name, value) =>
        name === "id" ? undefined : value,
      );
      if (!rowKeys.has(structure)) rowKeys.set(structure, rowKeys.size);
      return rowKeys.get(structure);
    });
    const literal = joinRows(chunks),
      key = keys.join(",");
    const entry = { chunks, keys, text: literal, number: 0 };
    bodies.set(reply, entry);
    let saved = 0,
      selected;
    const candidates = new Set([
      exact.get(key),
      starts.get(keys[0]),
      ends.get(keys.at(-1)),
      previousFull,
    ]);
    for (const original of candidates) {
      if (!original) continue;
      const number = original.number || nextNumber;
      const shorter = reuse(entry, original, number);
      if (!shorter) continue;
      const marked = original.number
        ? original.text
        : "**本场对白 " + number + "**\n\n" + numberRows(original.chunks);
      const overhead = original.number
        ? 0
        : bytes(marked) - bytes(original.text);
      const gain = bytes(literal) - bytes(shorter) - overhead;
      if (gain > saved) {
        saved = gain;
        selected = { original, shorter, marked };
      }
    }
    if (selected) {
      entry.text = selected.shorter;
      if (!selected.original.number) {
        selected.original.number = nextNumber++;
        selected.original.text = selected.marked;
      }
    } else {
      previousFull = entry;
      exact.set(key, entry);
      starts.set(keys[0], entry);
      ends.set(keys.at(-1), entry);
    }
  }
  return bodies;
}

export function readableDiscussion(
  discussion,
  characters,
  renderRow,
  topicLevel = 5,
) {
  const heading = "#".repeat(topicLevel);
  const outline = [...discussionOutline(discussion, characters)];
  const bodies = responseBodies(outline, renderRow),
    out = [];
  for (const part of outline) {
    const { text, kind, reply } = part;
    if (part.rows) {
      out.push(bodies.get(reply).text);
      continue;
    }
    if (kind === "entry") continue; // The entry is marked on its topic heading.
    if (kind === "exit" && !reply.alternatives.length) continue;
    if (kind === "trigger") {
      // before/loop/after inherit their event's natural continuation. For an
      // explicit override, say where the reader goes after finishing this body.
      const route =
        (reply.exit.mode !== "default" ||
          ["before", "loop", "after"].includes(reply.event)) &&
        !reply.alternatives.length
          ? " · 读完 → " + exitName(discussion, reply.event, reply.exit)
          : "";
      out.push("**" + text + "**" + route);
    } else if (kind === "topic")
      out.push(heading + " " + text + (part.entry ? "（入口）" : ""));
    else if (kind === "statement" || kind === "common")
      out.push(heading + "# " + text);
    else if (kind === "phrase") out.push("> " + text.replace(/\n/g, "\n> "));
    else out.push(text);
  }
  return out.join("\n\n");
}
