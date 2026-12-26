/**
 * Whatever the robot made is called this, by the number of the idea that it was, so it never gets in the way of
 * anything that was built in. A part of something is named after it: `made-12-parry`.
 */
export type Made = `made-${string}`;
export const isMade = (id: string): id is Made => id.startsWith('made-');
