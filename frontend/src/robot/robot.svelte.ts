import { Robot as Core } from '../../bindings/questline/api/index.js';
import { Talk } from './talk.svelte.js';

/** The conversations with the robot. */
export const robot = new Talk(Core, 'chat', 'robot');
