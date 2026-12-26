import { VIEW_ELEVATION } from './player';
import type { Point } from './orc';

// The red dragon, in native map pixels. It prowls a beat on the palace path on all fours and, at each stop,
// squares up to the viewer, beats its wings and roars.
export const DRAGON_HOME = { x: 1025, y: 426 };
export const DRAGON_PATROL = [
  { x: 1025, y: 426 }, { x: 1072, y: 440 }, { x: 1046, y: 456 }, { x: 996, y: 444 },
] as const;
/** Map pixels to one model unit: the dragon stands 1.58 units to its wing claws and is 2 long. */
export const DRAGON_UNIT = 41.2;
/** Ground covered by one full walk cycle (each foot steps once) in model units; the pose plants the feet to this. */
export const DRAGON_STRIDE_UNITS = .36;
const STRIDE = DRAGON_STRIDE_UNITS * DRAGON_UNIT;
/** Walking speed over the ground in map pixels a second: about one unhurried cycle a second. */
export const DRAGON_WALK = 14;
const ACCEL = 22, TURN = 1.7;
/** Ground the feet cover for each radian turned, in map pixels: the dragon steps round, it does not spin on planted feet. */
const TURN_ARM = 18;
/** Seconds it stands at a stop before the wing display, turning to face out of the map, and after it. */
export const DRAGON_PAUSE = 1.4;
export const DRAGON_REST = 1.3;
export const DRAGON_DISPLAY_TIME = 4.2;
/** Wing beats in one display. */
export const DRAGON_BEATS = 4;
/** Where it faces to display: out of the map and a little to its left, so both wings show. */
export const DRAGON_DISPLAY_YAW = .35;

export type DragonMode = 'patrol' | 'pause' | 'display' | 'rest';
export type DragonState = {
  x: number; y: number; yaw: number;
  /** Ground speed in map pixels a second. */
  speed: number;
  mode: DragonMode; timer: number; waypoint: number;
  /** Walk cycle angle, advanced by ground walked and by stepping round a turn. */
  gait: number;
  /** How fast the feet are stepping, in map pixels of foot travel a second (walking plus turning). */
  stepping: number;
  /** Share of that stepping that carries the body forward, 0 turning on the spot to 1 walking straight. */
  travel: number;
  /** Progress of the current wing display, 0..1. */
  display: number;
  /** Displays finished so far. */
  displays: number;
};
export const createDragon = (): DragonState => ({
  ...DRAGON_HOME, yaw: DRAGON_DISPLAY_YAW, speed: 0, mode: 'pause', timer: DRAGON_PAUSE, waypoint: 0, gait: 0, stepping: 0, travel: 1, display: 0, displays: 0,
});

const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const FLAT = Math.sin(VIEW_ELEVATION);

/** The display as weights: `rear` lifts the chest and neck, `flap` is the wing beat strength, `beat` the wing stroke angle, `roar` opens the jaws. */
export function dragonDisplay(display: number): { rear: number; flap: number; beat: number; roar: number } {
  if (display <= 0 || display >= 1) return { rear: 0, flap: 0, beat: 0, roar: 0 };
  const rear = smooth(display / .16) * (1 - smooth((display - .84) / .16));
  const flap = smooth((display - .06) / .12) * (1 - smooth((display - .8) / .14));
  const roar = smooth((display - .3) / .1) * (1 - smooth((display - .66) / .12));
  return { rear, flap, beat: (display - .1) / .76 * DRAGON_BEATS * Math.PI * 2, roar };
}

/** Turns toward `want`, stepping the feet round, and returns how far off it still is. */
function turn(s: DragonState, want: number, dt: number): number {
  const diff = Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw));
  const by = diff * (1 - Math.exp(-TURN * dt));
  s.yaw += by;
  return Math.abs(by);
}

/** Advances the walk cycle by the ground walked and the ground the feet cover turning. */
function stepFeet(s: DragonState, walked: number, turned: number, dt: number) {
  const round = turned * TURN_ARM, total = walked + round;
  s.gait += total / STRIDE * Math.PI * 2;
  if (dt > 0) s.stepping += (total / dt - s.stepping) * (1 - Math.exp(-10 * dt));
  if (total > 1e-6) s.travel += (walked / total - s.travel) * (1 - Math.exp(-8 * dt));
}

/** Advances the dragon. Returns true on the single step in which a wing display ends. */
export function stepDragon(s: DragonState, delta: number): boolean {
  const dt = Math.min(Math.max(delta, 0), .05);
  if (s.mode === 'display') {
    s.display += dt / DRAGON_DISPLAY_TIME;
    s.speed = 0; stepFeet(s, 0, 0, dt);
    if (s.display < 1) return false;
    s.display = 0; s.displays += 1; s.mode = 'rest'; s.timer = DRAGON_REST;
    return true;
  }
  if (s.mode === 'pause' || s.mode === 'rest') {
    s.speed -= Math.min(s.speed, ACCEL * 2 * dt);
    const walked = s.speed * dt;
    s.x += Math.sin(s.yaw) * walked; s.y += Math.cos(s.yaw) * walked * FLAT;
    s.timer -= dt;
    if (s.mode === 'pause') {
      const want = Math.atan2(Math.sin(DRAGON_DISPLAY_YAW - s.yaw), Math.cos(DRAGON_DISPLAY_YAW - s.yaw));
      stepFeet(s, walked, turn(s, DRAGON_DISPLAY_YAW, dt), dt);
      if (s.timer <= 0 && Math.abs(want) < .1 && s.stepping < 1.5) { s.mode = 'display'; s.display = 0; }
    } else {
      stepFeet(s, walked, 0, dt);
      if (s.timer <= 0) { s.mode = 'patrol'; s.waypoint = (s.waypoint + 1) % DRAGON_PATROL.length; }
    }
    return false;
  }
  const target: Point = DRAGON_PATROL[s.waypoint] ?? DRAGON_HOME;
  // Distances on the ground: the map is seen from above at an angle, so up/down pixels count for more.
  const dx = target.x - s.x, dz = (target.y - s.y) / FLAT, far = Math.hypot(dx, dz);
  if (far < .6) { s.mode = 'pause'; s.timer = DRAGON_PAUSE; return false; }
  const want = Math.atan2(dx, dz), off = Math.abs(Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw)));
  const turned = turn(s, want, dt);
  // It walks where it faces, so it comes round in an arc: slowly while far off line, easing up as it arrives.
  const aim = DRAGON_WALK * Math.max(.12, Math.cos(Math.min(off * 1.3, Math.PI / 2))) * Math.min(1, .25 + far / 10);
  s.speed += Math.min(Math.max(aim - s.speed, -ACCEL * 2 * dt), ACCEL * dt);
  // Close in and nearly on line it finishes straight onto the mark instead of circling it.
  const walked = Math.min(far, s.speed * dt), direct = far < 4 || off < .12;
  const hx = direct ? dx / far : Math.sin(s.yaw), hz = direct ? dz / far : Math.cos(s.yaw);
  s.x += hx * walked; s.y += hz * walked * FLAT;
  stepFeet(s, walked, turned, dt);
  return false;
}
