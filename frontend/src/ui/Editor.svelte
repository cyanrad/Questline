<script lang="ts">
  import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands';
  import { markdown, markdownKeymap, markdownLanguage } from '@codemirror/lang-markdown';
  import { EditorSelection, EditorState } from '@codemirror/state';
  import { EditorView, keymap, placeholder, type Command } from '@codemirror/view';
  import { Browser } from '@wailsio/runtime';
  import { untrack } from 'svelte';
  import { livePreview } from './livePreview.js';

  let {
    value = $bindable(),
    label,
    words,
  }: {
    value: string;
    label: string;
    /** Shown in the corner once there are any. Go counts them, because the length of a description pays. */
    words: number;
  } = $props();

  /** Wraps the selection in a mark, or unwraps it if it already is. */
  const toggle =
    (mark: string): Command =>
    (view) => {
      const { state } = view;
      const n = mark.length;
      view.dispatch(
        state.changeByRange((range) => {
          const { from, to } = range;
          const before = state.sliceDoc(Math.max(from - n, 0), from);
          if (before === mark && state.sliceDoc(to, to + n) === mark) {
            return {
              changes: [{ from: from - n, to: from }, { from: to, to: to + n }],
              range: EditorSelection.range(from - n, to - n),
            };
          }
          return {
            changes: [{ from, insert: mark }, { from: to, insert: mark }],
            range: EditorSelection.range(from + n, to + n),
          };
        }),
        { scrollIntoView: true, userEvent: 'input' },
      );
      return true;
    };

  /** Tab indents inside a list and otherwise moves on to the next field. */
  const inList =
    (command: Command): Command =>
    (view) =>
      /^\s*([-*+]|\d+[.)])\s/.test(view.state.doc.lineAt(view.state.selection.main.head).text) && command(view);

  function mount(node: HTMLElement): () => void {
    const view = new EditorView({
      parent: node,
      state: EditorState.create({
        doc: untrack(() => value),
        extensions: [
          keymap.of([
            { key: 'Mod-b', run: toggle('**') },
            { key: 'Mod-i', run: toggle('*') },
            { key: 'Tab', run: inList(indentMore), shift: inList(indentLess) },
            // Ctrl+Enter belongs to the popup, which saves on it.
            ...[...markdownKeymap, ...historyKeymap, ...defaultKeymap].filter((k) => k.key !== 'Mod-Enter'),
          ]),
          history(),
          markdown({ base: markdownLanguage }),
          livePreview,
          placeholder(untrack(() => label)),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': untrack(() => label), spellcheck: 'true' }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) value = u.state.doc.toString();
          }),
          EditorView.domEventHandlers({
            mousedown(e) {
              const url = (e.target as Element).closest<HTMLElement>('.md-link')?.dataset.url;
              if (!url || !(e.ctrlKey || e.metaKey) || !/^(https?:|mailto:)/i.test(url)) return false;
              e.preventDefault();
              void Browser.OpenURL(url);
              return true;
            },
          }),
        ],
      }),
    });
    return () => view.destroy();
  }
</script>

<div class="editor well">
  <div class="text" {@attach mount}></div>
  {#if words}<span class="words" aria-label="{words} words">{words}</span>{/if}
</div>

<style>
  .editor {
    position: relative;
    min-height: 0;
    overflow: hidden;
    display: flex;
    border-radius: var(--radius-m);
  }

  .text {
    flex: 1;
    min-width: 0;
    display: flex;
  }

  /* On a patch of the background, so that text scrolling by underneath doesn't run through it. */
  .words {
    position: absolute;
    right: 9px;
    bottom: 5px;
    padding: 2px 5px;
    border-radius: var(--radius-s);
    background: var(--well);
    color: var(--text-faint);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    pointer-events: none;
  }

  .editor :global {
    .cm-editor {
      flex: 1;
      min-width: 0;
      outline: none;
    }

    .cm-scroller {
      font: 400 14px/1.6 var(--font);
      font-size-adjust: var(--font-height);
    }

    .cm-content {
      /* The last line stays clear of the word count. */
      padding: 12px 14px 26px;
      caret-color: var(--text);
    }

    .cm-line {
      padding: 0;
    }

    .cm-placeholder {
      color: var(--text-faint);
    }

    .md-strong { font-weight: 700; }
    .md-em { font-style: italic; }
    .md-strike { text-decoration: line-through; color: var(--text-soft); }

    .md-code {
      padding: 1px 5px;
      border-radius: 5px;
      background: var(--tint);
      font: 0.9em ui-monospace, Consolas, monospace;
    }

    .md-heading { font-weight: 600; line-height: 1.35; }
    .md-h1 { font-size: 1.55em; }
    .md-h2 { font-size: 1.32em; }
    .md-h3 { font-size: 1.16em; }

    .md-link {
      color: var(--gem);
      text-decoration: underline;
      text-decoration-color: color-mix(in srgb, var(--gem) 40%, transparent);
      text-underline-offset: 3px;
    }

    .md-bullet {
      display: inline-block;
      width: 5px;
      height: 5px;
      margin: 0 2px 0 1px;
      border-radius: 50%;
      background: var(--text-soft);
      vertical-align: middle;
    }

    .md-number { color: var(--text-soft); font-variant-numeric: tabular-nums; }

    .md-check {
      width: 14px;
      height: 14px;
      margin: 0 3px 0 0;
      vertical-align: -2px;
      accent-color: var(--status-done);
      cursor: pointer;
    }

    .md-done { color: var(--text-faint); text-decoration: line-through; }

    .md-quote {
      padding-left: 12px;
      border-left: 2px solid var(--line-strong);
      color: var(--text-soft);
    }

    .md-fence {
      padding: 0 12px;
      background: var(--tint);
      font: 13px/1.6 ui-monospace, Consolas, monospace;
    }

    .md-fence.md-first { border-radius: var(--radius-s) var(--radius-s) 0 0; }
    .md-fence.md-last { border-radius: 0 0 var(--radius-s) var(--radius-s); }

    .md-rule {
      display: inline-block;
      width: 100%;
      height: 1px;
      vertical-align: middle;
      background: var(--line-strong);
    }
  }
</style>
