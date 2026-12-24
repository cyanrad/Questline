export type Span = { kind: 'text' | 'strong' | 'em' | 'code'; text: string };
export type Block = { kind: 'p' | 'li' | 'pre'; spans: Span[] };

const MARKS = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/;

function spansOf(line: string): Span[] {
  return line
    .split(MARKS)
    .filter(Boolean)
    .map((piece): Span => {
      if (piece.length > 4 && piece.startsWith('**') && piece.endsWith('**')) return { kind: 'strong', text: piece.slice(2, -2) };
      if (piece.length > 2 && piece.startsWith('`') && piece.endsWith('`')) return { kind: 'code', text: piece.slice(1, -1) };
      if (piece.length > 2 && piece.startsWith('*') && piece.endsWith('*')) return { kind: 'em', text: piece.slice(1, -1) };
      return { kind: 'text', text: piece };
    });
}

/** The little markdown that a robot of few words uses. Everything else stays as it was written, and none of it is ever HTML. */
export function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  let open = false;
  let fence: string[] | null = null;
  for (const line of text.split('\n')) {
    if (line.trimStart().startsWith('```')) {
      if (fence) blocks.push({ kind: 'pre', spans: [{ kind: 'text', text: fence.join('\n') }] });
      fence = fence ? null : [];
      open = false;
    } else if (fence) fence.push(line);
    else if (!line.trim()) open = false;
    else {
      const item = line.match(/^\s*(?:[-*]|\d+[.)])\s+(.*)$/);
      const plain = line.replace(/^#{1,6}\s+/, '');
      if (item) blocks.push({ kind: 'li', spans: spansOf(item[1]) });
      else if (open) blocks.at(-1)!.spans.push({ kind: 'text', text: '\n' }, ...spansOf(plain));
      else blocks.push({ kind: 'p', spans: spansOf(plain) });
      open = !item;
    }
  }
  if (fence?.length) blocks.push({ kind: 'pre', spans: [{ kind: 'text', text: fence.join('\n') }] });
  return blocks;
}
