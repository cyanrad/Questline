import { syntaxTree } from '@codemirror/language';
import type { EditorState, Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import type { SyntaxNodeRef } from '@lezer/common';

/**
 * Obsidian-style live preview. Formatting is always applied; the characters that produce it are
 * hidden unless the selection touches the element they belong to.
 */

class Bullet extends WidgetType {
  eq(): boolean {
    return true;
  }
  toDOM(): HTMLElement {
    const el = document.createElement('span');
    el.className = 'md-bullet';
    return el;
  }
}

class Rule extends WidgetType {
  eq(): boolean {
    return true;
  }
  toDOM(): HTMLElement {
    const el = document.createElement('span');
    el.className = 'md-rule';
    return el;
  }
}

class Checkbox extends WidgetType {
  readonly checked: boolean;
  constructor(checked: boolean) {
    super();
    this.checked = checked;
  }
  eq(other: Checkbox): boolean {
    return other.checked === this.checked;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement('input');
    el.type = 'checkbox';
    el.className = 'md-check';
    el.checked = this.checked;
    el.onmousedown = (e) => {
      e.preventDefault();
      const line = view.state.doc.lineAt(view.posAtDOM(el));
      const marker = line.text.search(/\[[ xX]\]/);
      if (marker < 0) return;
      const at = line.from + marker + 1;
      view.dispatch({ changes: { from: at, to: at + 1, insert: this.checked ? ' ' : 'x' } });
    };
    return el;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

const hide = Decoration.replace({});
const bullet = Decoration.replace({ widget: new Bullet() });
const rule = Decoration.replace({ widget: new Rule() });

const INLINE: Record<string, string> = {
  StrongEmphasis: 'md-strong',
  Emphasis: 'md-em',
  Strikethrough: 'md-strike',
  InlineCode: 'md-code',
};

const INLINE_MARKS = new Set(['EmphasisMark', 'StrikethroughMark', 'CodeMark']);

export function buildDecorations(
  state: EditorState,
  focused: boolean,
  visible: readonly { from: number; to: number }[],
): DecorationSet {
  const { doc } = state;
  const out: Range<Decoration>[] = [];

  const touched = (from: number, to: number) =>
    focused && state.selection.ranges.some((r) => r.from <= to && r.to >= from);

  const conceal = (from: number, to: number, how = hide) => {
    // A plugin may not replace across a line break.
    if (to > from && doc.lineAt(from).to >= to) out.push(how.range(from, to));
  };

  /** Extends a mark over the one space that follows it. */
  const withSpace = (to: number) => (doc.sliceString(to, to + 1) === ' ' ? to + 1 : to);

  const styleLines = (from: number, to: number, className: string, view: { from: number; to: number }) => {
    const last = doc.lineAt(Math.min(to, view.to)).number;
    for (let n = doc.lineAt(Math.max(from, view.from)).number; n <= last; n++) {
      const line = doc.line(n);
      const ends = `${line.from <= from ? ' md-first' : ''}${line.to >= to ? ' md-last' : ''}`;
      out.push(Decoration.line({ class: className + ends }).range(line.from));
    }
  };

  const visit = (node: SyntaxNodeRef, view: { from: number; to: number }): void => {
    const { name, from, to } = node;
    const inline = INLINE[name];

    if (inline) {
      out.push(Decoration.mark({ class: inline }).range(from, to));
      if (touched(from, to)) return;
      for (let child = node.node.firstChild; child; child = child.nextSibling) {
        if (INLINE_MARKS.has(child.name)) conceal(child.from, child.to);
      }
    } else if (name.startsWith('ATXHeading')) {
      const line = doc.lineAt(from);
      out.push(Decoration.line({ class: `md-heading md-h${name.at(-1)}` }).range(line.from));
      const mark = node.node.firstChild;
      if (mark && !touched(line.from, line.to)) conceal(mark.from, withSpace(mark.to));
    } else if (name === 'Link') {
      const marks = node.node.getChildren('LinkMark');
      const url = node.node.getChild('URL');
      if (!url || marks.length < 3) return;
      out.push(
        Decoration.mark({ class: 'md-link', attributes: { 'data-url': doc.sliceString(url.from, url.to) } }).range(from, to),
      );
      if (touched(from, to)) return;
      conceal(marks[0].from, marks[0].to);
      conceal(marks[1].from, to);
    } else if (name === 'URL' && node.node.parent?.name !== 'Link' && node.node.parent?.name !== 'Image') {
      out.push(Decoration.mark({ class: 'md-link', attributes: { 'data-url': doc.sliceString(from, to) } }).range(from, to));
    } else if (name === 'ListMark') {
      const task = node.node.nextSibling;
      if (task?.name === 'Task') {
        const box = task.firstChild;
        if (!box || touched(from, box.to)) return;
        const checked = /x/i.test(doc.sliceString(box.from, box.to));
        conceal(from, box.to, Decoration.replace({ widget: new Checkbox(checked) }));
        if (checked) out.push(Decoration.mark({ class: 'md-done' }).range(box.to, Math.max(task.to, box.to + 1)));
      } else if (node.node.parent?.parent?.name === 'BulletList') {
        if (!touched(from, to)) conceal(from, to, bullet);
      } else {
        out.push(Decoration.mark({ class: 'md-number' }).range(from, to));
      }
    } else if (name === 'Blockquote') {
      styleLines(from, to, 'md-quote', view);
    } else if (name === 'QuoteMark') {
      const line = doc.lineAt(from);
      if (!touched(line.from, line.to)) conceal(from, withSpace(to));
    } else if (name === 'FencedCode') {
      styleLines(from, to, 'md-fence', view);
      if (touched(from, to)) return;
      for (const mark of node.node.getChildren('CodeMark')) conceal(mark.from, doc.lineAt(mark.from).to);
    } else if (name === 'HorizontalRule') {
      if (!touched(from, to)) conceal(from, to, rule);
    } else if (name === 'Escape') {
      if (!touched(from, to)) conceal(from, from + 1);
    }
  };

  for (const view of visible) {
    syntaxTree(state).iterate({ from: view.from, to: view.to, enter: (node) => visit(node, view) });
  }
  return Decoration.set(out, true);
}

export const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildDecorations(view.state, view.hasFocus, view.visibleRanges);
    }
    update(u: ViewUpdate): void {
      const parsed = syntaxTree(u.startState) !== syntaxTree(u.state);
      if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged || parsed) {
        this.decorations = buildDecorations(u.state, u.view.hasFocus, u.view.visibleRanges);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);
