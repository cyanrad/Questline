/** What the app around the page can do on Android. See MainActivity.java. */
interface Phone {
  /** What the bars of the phone cover at the top, right, bottom and left, as JSON. */
  covered(): string;
  /** Makes the bars readable on a light or a dark page. */
  look(light: boolean): void;
  /** A short buzz. */
  tick(): void;
  /** Installs the newer version that was downloaded. */
  install(): void;
  /** Opens the settings in which the app is allowed to see what is on the screen. */
  restrictors(): void;
  restricting(): boolean;
  /** Asks to be the one who tells the phone where sites are. */
  guardNetwork(): void;
  guardingNetwork(): boolean;
}

declare global {
  interface Window {
    phone?: Phone;
    /** What the app around the page calls. */
    questline?: { cover: (sides: number[]) => void; back: () => boolean };
  }
}

export const phone = window.phone;

/** Fingers can't point at something without touching it, and need more room. */
export const touch = matchMedia('(hover: none)').matches;

/** A screen for one thing at a time. The desktop app is never this narrow, and a phone is when it is upright. */
export const NARROW = '(max-width: 640px)';

/** How long a finger rests on something before it is picked up. Moving sooner than that scrolls. */
export const LIFT_MS = 300;
/** How far a resting finger may slip, in pixels. */
export const SLIP = 9;
