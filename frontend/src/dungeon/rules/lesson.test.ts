import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLASSES, CLASS_IDS, type ClassId } from '../data/abilities.ts';
import { nodesOf } from '../data/nodes.ts';
import { BASICS, description, lesson, type Lesson } from './lesson.ts';

function play(id: Lesson, who: ClassId) {
  const demo = lesson(id, who);
  demo.advance(demo.duration);
  return demo;
}

test('every node, attack and control has a playable demonstration with its keys and actor in frame', () => {
  for (const who of CLASS_IDS) {
    const all = [...nodesOf(who), ...Object.values(CLASSES[who].abilities), ...Object.keys(BASICS) as (keyof typeof BASICS)[]];
    for (const id of all) {
      const run = lesson(id, who);
      assert.ok(description(id).text && run.cues.some((cue) => cue.key), id);
      for (let t = 0; t < run.duration; t += 1/30) {
        assert.ok(run.advance(t).label);
        const { x, y } = run.w.player;
        assert.ok(Math.abs(x - run.center.x) + 14 < run.width / 2, id + ' horizontal');
        assert.ok(Math.abs(y - run.center.y) + 14 < (run.width * 230) / 840, id + ' vertical');
      }
    }
  }
});

test('demonstration inputs connect, including timed attacks and combinations', () => {
  for (const [id, event, count] of [
    ['slash', 'hit', 3], ['deflect', 'deflect', 1], ['vault', 'plunge', 1], ['hook', 'caught', 1],
    ['behind you', 'hit', 1], ['riposte', 'hit', 2], ['step in', 'deflect', 1], ['meet halfway', 'plunge', 1],
    ['stand fast', 'deflect', 1], ['double step', 'dash', 2], ['overreach', 'swing', 2], ['untouched', 'hit', 2],
    ['last third', 'die', 1], ['into the wall', 'caught', 1], ['read the swing', 'dodge', 1],
    ['ray', 'hit', 3], ['banish', 'hit', 2], ['blink', 'rift', 1], ['prism', 'hit', 3], ['death ray', 'dust', 1],
    ['looking glass', 'prism', 2], ['supernova', 'hit', 2], ['staredown', 'hit', 2], ['false idol', 'strike', 1], ['shatter', 'shatter', 1], ['white light', 'dust', 3],
    ['first light', 'hit', 1], ['nowhere', 'dodge', 1], ['return ticket', 'blink', 2], ['dust to dust', 'dust', 3],
  ] as const) {
    const mage = [...nodesOf('wizard'), ...Object.values(CLASSES.wizard.abilities)] as Lesson[];
    const { events } = play(id, mage.includes(id) ? 'wizard' : 'warrior');
    assert.equal(events.filter((e) => e.event.type === event).length, count, id);
  }
});
