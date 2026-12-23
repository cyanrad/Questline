import type { Viewport } from '@xyflow/svelte';
import { Tags } from '../../bindings/questline/services/index.js';
import { game, type Tag } from '../game.svelte.js';
import { placeBranch, type Point } from '../lib/placement.js';
import { lineage } from '../lib/tree.js';

const BRANCH_COLORS = 6;

/** A skill that has a place in the tree but no name yet. */
export interface Draft extends Point {
  parentId: number | null;
}

/** What the user is doing in the skill tree. */
class Tree {
  selected = $state<number | null>(null);
  renaming = $state<number | null>(null);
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

  toneOf(id: number | null): string {
    const root = id === null ? undefined : lineage(game.tags, id).at(-1);
    return (root && this.#tones.get(root.id)) ?? 'var(--text-soft)';
  }

  /** Whether the skill being moved could grow from this one. Go has the final say. */
  canLinkTo(id: number): boolean {
    return this.linking !== null && !lineage(game.tags, id).some((t) => t.id === this.linking);
  }

  reset(): void {
    this.selected = this.renaming = this.linking = this.draft = null;
  }

  select(id: number | null): void {
    this.reset();
    this.selected = id;
  }

  startRoot(at: Point): void {
    this.reset();
    this.draft = { x: Math.round(at.x), y: Math.round(at.y), parentId: null };
  }

  startBranch(parent: Tag): void {
    const grandparent = game.tags.find((t) => t.id === parent.parentId) ?? null;
    const spot = placeBranch(parent, grandparent, game.tags);
    this.reset();
    this.draft = { ...spot, parentId: parent.id };
  }

  /** Names the draft or renames a skill. A refused name stays in its field to be fixed. */
  async submitName(name: string): Promise<void> {
    const { draft, renaming } = this;
    // Pressing Enter also blurs the field, which would submit a second time.
    if (this.#naming) return;
    if (!name.trim()) {
      this.draft = this.renaming = null;
      return;
    }
    this.#naming = true;
    await game.attempt(async () => {
      if (draft) {
        const tag = await Tags.Create(name, draft.parentId, draft.x, draft.y);
        game.putTag(tag);
        this.select(tag.id);
      } else if (renaming !== null) {
        game.putTag(await Tags.Rename(renaming, name));
        this.renaming = null;
      }
    });
    this.#naming = false;
  }

  async linkTo(parentId: number | null): Promise<void> {
    const id = this.linking;
    this.linking = null;
    if (id !== null) await game.attempt(async () => game.putTag(await Tags.Reparent(id, parentId)));
  }

  place(id: number, at: Point): Promise<void> {
    return game.attempt(async () => game.putTag(await Tags.Place(id, at.x, at.y)));
  }

  async remove(id: number): Promise<void> {
    await game.attempt(async () => {
      await game.removeTag(id);
      this.reset();
    });
  }
}

export const tree = new Tree();
