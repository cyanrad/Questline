import type { Viewport } from '@xyflow/svelte';
import { Tags } from '../../bindings/questline/services/index.js';
import { game, type Tag } from '../game.svelte.js';
import { placeBranch, snap, type Point } from '../lib/placement.js';
import { lineage } from '../lib/tree.js';

const BRANCH_COLORS = 6;

/** A skill that has a place in the tree but no name yet. */
export interface Draft extends Point {
  parentId: number | null;
}

/** What the user is doing in the skill tree. */
class Tree {
  selected = $state<number | null>(null);
  draft = $state<Draft | null>(null);
  /** The skill whose new parent is being chosen. */
  linking = $state<number | null>(null);
  /** Where the user left the view, so the page reopens there. */
  viewport: Viewport | undefined;
  #naming = false;

  /** The selected skill and the two ancestors it shares XP with. */
  readonly sharing = $derived(
    this.selected === null ? [] : lineage(game.tags, this.selected).slice(0, 3).map((t) => t.id),
  );

  readonly #tones = $derived.by(() => {
    const roots = game.tags.filter((t) => t.parentId === null).sort((a, b) => a.id - b.id);
    return new Map(roots.map((t, i) => [t.id, `var(--branch-${(i % BRANCH_COLORS) + 1})`]));
  });

  /** A skill's own color, or that of the nearest ancestor that has one, or the one its root got by itself. */
  toneOf(id: number | null): string {
    const line = id === null ? [] : lineage(game.tags, id);
    const colored = line.find((t) => t.color);
    if (colored) return `var(--skill-${colored.color})`;
    return this.#tones.get(line.at(-1)?.id ?? 0) ?? 'var(--text-soft)';
  }

  /** The color a skill has under a parent, or as a root, as long as it isn't given one. */
  autoToneOf(id: number, parentId: number | null): string {
    return parentId === null ? (this.#tones.get(id) ?? 'var(--text-soft)') : this.toneOf(parentId);
  }

  /** Whether the skill being moved could grow from this one. Go has the final say. */
  canLinkTo(id: number): boolean {
    return this.linking !== null && !lineage(game.tags, id).some((t) => t.id === this.linking);
  }

  reset(): void {
    this.selected = this.linking = this.draft = null;
  }

  select(id: number | null): void {
    this.reset();
    this.selected = id;
  }

  startRoot(at: Point): void {
    this.reset();
    this.draft = { ...snap(at), parentId: null };
  }

  startBranch(parent: Tag): void {
    const grandparent = game.tags.find((t) => t.id === parent.parentId) ?? null;
    const spot = placeBranch(snap(parent), grandparent && snap(grandparent), game.tags.map(snap));
    this.reset();
    this.draft = { ...spot, parentId: parent.id };
  }

  /** Names the draft. A refused name stays in its field to be fixed. */
  async submitName(name: string): Promise<void> {
    const { draft } = this;
    // Pressing Enter also blurs the field, which would submit a second time.
    if (this.#naming || !draft) return;
    if (!name.trim()) {
      this.draft = null;
      return;
    }
    this.#naming = true;
    await game.attempt(async () => {
      const tag = await Tags.Create(name, draft.parentId, draft.x, draft.y);
      game.putTag(tag);
      this.select(tag.id);
    });
    this.#naming = false;
  }

  async linkTo(parentId: number | null): Promise<void> {
    const id = this.linking;
    this.linking = null;
    if (id !== null) await game.attempt(async () => game.putTag(await Tags.Reparent(id, parentId)));
  }

  place(id: number, at: Point): Promise<void> {
    const { x, y } = snap(at);
    return game.attempt(async () => game.putTag(await Tags.Place(id, x, y)));
  }
}

export const tree = new Tree();
