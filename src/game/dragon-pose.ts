// The red dragon's body pose as pure maths: a four-footed walk with planted feet (each leg solved as a two-bone
// reach to where its foot stands), the wing beat, the tail's travelling wave, the neck and the jaws, in the
// skeleton's own units (model faces +z, x is its left, ground at y = 0). Every bone's bind rotation is identity,
// so a bone's rotation in model space is its turn away from the sculpted pose. Joint positions: scripts/dragon/joints.py.
import rig from './dragon-rig.json';

export const DRAGON_BONES = [
  'Hips', 'Spine', 'Chest', 'Neck', 'Neck2', 'Head', 'Jaw',
  'LArm', 'LFore', 'LPaw', 'RArm', 'RFore', 'RPaw', 'LThigh', 'LShin', 'LFoot', 'RThigh', 'RShin', 'RFoot',
  'LWingArm', 'LWingFore', 'LFinger1', 'LFinger2', 'LFinger3', 'LFinger4', 'RWingArm', 'RWingFore', 'RFinger1', 'RFinger2', 'RFinger3', 'RFinger4',
  'Tail1', 'Tail2', 'Tail3', 'Tail4', 'Tail5', 'Tail6', 'Tail7', 'Tail8',
] as const;
export type DragonBone = typeof DRAGON_BONES[number];
export type Vec = [number, number, number];
/** x, y, z, w */
export type Quat = [number, number, number, number];
export type DragonPose = {
  /** Each bone's rotation relative to its parent. */
  local: Record<DragonBone, Quat>;
  /** How far the hips sit from their bind position. */
  hips: Vec;
};
export type DragonPoseInput = {
  /** Walk cycle angle: one full turn steps every foot once, in the order left hind, left fore, right hind, right fore. */
  gait: number;
  /** 0 standing to 1 stepping. */
  walk: number;
  /** Share of each step that carries the body forward: 1 walking straight, 0 stepping on the spot to turn. */
  travel: number;
  /** Seconds, for breathing, looking around and the idle tail. */
  time: number;
  /** Wing display weights from dragonDisplay. */
  rear: number; flap: number; beat: number; roar: number;
};

const heads = rig.head as Record<string, number[]>, tails = rig.tail as Record<string, number[]>;
const vec = (a: readonly number[] | undefined): Vec => [a?.[0] ?? 0, a?.[1] ?? 0, a?.[2] ?? 0];
const HEAD = Object.fromEntries(DRAGON_BONES.map(n => [n, vec(heads[n])])) as Record<DragonBone, Vec>;

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: Vec) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec): Vec => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const IDENTITY: Quat = [0, 0, 0, 1];
const X: Vec = [1, 0, 0], Y: Vec = [0, 1, 0], Z: Vec = [0, 0, 1];
function about(axis: Vec, angle: number): Quat { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; }
function qmul(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
const inv = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
function turn(q: Quat, v: Vec): Vec {
  const u: Vec = [q[0], q[1], q[2]], t = mul(cross(u, v), 2);
  return add(add(v, mul(t, q[3])), cross(u, t));
}
/** The shortest turn taking unit vector `from` to unit vector `to`. */
function arc(from: Vec, to: Vec): Quat {
  const d = dot(from, to);
  if (d < -.9999) return about(unit(Math.abs(from[0]) < .9 ? cross(from, X) : cross(from, Y)), Math.PI);
  const c = cross(from, to), w = 1 + d, l = Math.hypot(c[0], c[1], c[2], w) || 1;
  return [c[0] / l, c[1] / l, c[2] / l, w / l];
}
/** Yaw, then roll, then pitch: positive pitch tips the nose down, positive yaw turns to the dragon's left. */
const ypr = (yaw: number, pitch: number, roll: number): Quat => qmul(qmul(about(Y, yaw), about(Z, roll)), about(X, pitch));

const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const frac = (v: number) => v - Math.floor(v);
const TAU = Math.PI * 2;

export type DragonLeg = 'LH' | 'LF' | 'RH' | 'RF';
type LegSpec = {
  upper: DragonBone; lower: DragonBone; foot: DragonBone; root: 'Hips' | 'Chest';
  /** Where in the cycle this foot lands. */
  offset: number;
  /** How far ahead of its sculpted spot the foot's stride is centred. */
  centre: number;
  lift: number; curl: number;
};
/** A walking gait: one foot in the air at a time, each fore foot following the hind foot on its own side. */
const LEGS: Record<DragonLeg, LegSpec> = {
  LH: { upper: 'LThigh', lower: 'LShin', foot: 'LFoot', root: 'Hips', offset: 0, centre: .03, lift: .06, curl: .45 },
  LF: { upper: 'LArm', lower: 'LFore', foot: 'LPaw', root: 'Chest', offset: .25, centre: -.07, lift: .075, curl: .7 },
  RH: { upper: 'RThigh', lower: 'RShin', foot: 'RFoot', root: 'Hips', offset: .5, centre: -.04, lift: .06, curl: .45 },
  RF: { upper: 'RArm', lower: 'RFore', foot: 'RPaw', root: 'Chest', offset: .75, centre: -.07, lift: .075, curl: .7 },
};
/** Share of the cycle a foot spends on the ground: three feet are always down. */
export const DRAGON_STANCE = .74;

/** Where one foot's ankle stands in model space, and how far its toes curl down, at this point of the walk. */
export function dragonFoot(leg: DragonLeg, gait: number, walk: number, travel: number, stride: number): { at: Vec; curl: number } {
  const spec = LEGS[leg], rest = HEAD[spec.foot], p = frac(gait / TAU - spec.offset), half = DRAGON_STANCE * stride / 2 * travel;
  let z: number, lift = 0, curl = 0;
  if (p < DRAGON_STANCE) z = half * (1 - 2 * p / DRAGON_STANCE);
  else {
    // In the air: carried forward in a low arc, toes hanging until they reach out to land.
    const v = (p - DRAGON_STANCE) / (1 - DRAGON_STANCE), up = Math.sin(Math.PI * v);
    z = half * (2 * smooth(v) - 1); lift = spec.lift * up; curl = spec.curl * up * (1 - .75 * v);
  }
  return { at: [rest[0], rest[1] + lift * walk, rest[2] + (spec.centre + z) * walk], curl: curl * walk };
}

/** Two-bone reach: the model-space rotations of the upper and lower leg that put the ankle on `target`, bending the way the sculpt bends. */
function reach(spec: LegSpec, hip: Vec, target: Vec, parent: Quat): { upper: Quat; lower: Quat } {
  const a0 = HEAD[spec.upper], b0 = HEAD[spec.lower], c0 = HEAD[spec.foot];
  const u0 = sub(b0, a0), v0 = sub(c0, b0), e0 = unit(sub(c0, a0)), n0 = unit(cross(u0, v0));
  const a = len(u0), b = len(v0), want = sub(target, hip);
  const d = Math.min(Math.max(len(want), Math.abs(a - b) + .01), (a + b) * .995);
  const signed = (from: Vec, to: Vec) => Math.atan2(dot(n0, cross(from, to)), dot(from, to));
  const s0 = signed(e0, u0), alpha = Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))));
  const bendUpper = about(n0, Math.sign(s0) * alpha - s0);
  const bendLower = about(n0, signed(v0, sub(mul(e0, d), turn(bendUpper, u0))));
  const swing = qmul(arc(turn(parent, e0), unit(want)), parent);
  return { upper: qmul(swing, bendUpper), lower: qmul(swing, bendLower) };
}

export const createDragonPose = (): DragonPose => ({
  local: Object.fromEntries(DRAGON_BONES.map(n => [n, [...IDENTITY] as Quat])) as Record<DragonBone, Quat>, hips: [0, 0, 0],
});

const deg = Math.PI / 180;
// Wing finger fan: how far each finger closes toward the innermost one when the wing folds (left wing, about +z).
const FOLD = [-34, -22, -10, 0] as const;

/** Writes the whole body's pose into `out` and returns it. `stride` is the ground one walk cycle covers, in model units. */
export function dragonPose(input: DragonPoseInput, stride: number, out: DragonPose): DragonPose {
  const { gait: g, time: t, rear, flap, roar } = input;
  const walk = Math.min(1, Math.max(0, input.walk)), still = 1 - walk;
  const breath = Math.sin(t * 1.5);
  const set = (name: DragonBone, q: Quat) => { const o = out.local[name]; o[0] = q[0]; o[1] = q[1]; o[2] = q[2]; o[3] = q[3]; };

  // Body: the hips and shoulders each dip as their own pair of legs passes, the spine bends side to side toward
  // the hind foot reaching forward, and the weight shifts over the feet still on the ground.
  const hipYaw = .075 * walk * Math.sin(g + .5), chestYaw = -.06 * walk * Math.sin(g - 1.07);
  const hipRoll = .04 * walk * Math.sin(g + 1.2), chestRoll = -.035 * walk * Math.sin(g - .4);
  const hipPitch = .018 * walk * Math.sin(2 * g + .6), chestPitch = -.15 * rear + .012 * breath - .014 * walk * Math.sin(2 * g + 2.1);
  const hips = ypr(hipYaw, hipPitch - .03 * rear, hipRoll);
  const chest = ypr(chestYaw, chestPitch, chestRoll);
  const spine = ypr((hipYaw + chestYaw) / 2, (hipPitch + chestPitch) / 2 - .02 * rear, (hipRoll + chestRoll) / 2);
  out.hips[0] = .016 * walk * Math.sin(g + 2.2);
  out.hips[1] = -.018 * walk - .009 * walk * Math.cos(2 * g + .4) + .004 * breath * still - .012 * rear;
  out.hips[2] = .01 * walk * Math.sin(2 * g);
  const hipsAt = add(HEAD.Hips, out.hips);
  const spineAt = add(hipsAt, turn(hips, sub(HEAD.Spine, HEAD.Hips)));
  const chestAt = add(spineAt, turn(spine, sub(HEAD.Chest, HEAD.Spine)));
  set('Hips', hips); set('Spine', qmul(inv(hips), spine)); set('Chest', qmul(inv(spine), chest));

  // Legs: each ankle is put where its foot stands on the ground, so a planted foot stays planted while the body moves over it.
  for (const leg of ['LH', 'LF', 'RH', 'RF'] as const) {
    const spec = LEGS[leg], parent = spec.root === 'Hips' ? hips : chest, origin = spec.root === 'Hips' ? hipsAt : chestAt;
    const hip = add(origin, turn(parent, sub(HEAD[spec.upper], HEAD[spec.root])));
    const foot = dragonFoot(leg, g, walk, input.travel, stride);
    const { upper, lower } = reach(spec, hip, foot.at, parent);
    set(spec.upper, qmul(inv(parent), upper)); set(spec.lower, qmul(inv(upper), lower)); set(spec.foot, qmul(inv(lower), about(X, foot.curl)));
  }

  // Neck and head: the neck takes out the shoulders' swing so the head rides level, looks around slowly, and
  // stretches up and forward to roar.
  const look = .2 * Math.sin(t * .37) + .09 * Math.sin(t * .83 + 1), nod = .05 * Math.sin(t * .53 + .7);
  const shake = roar * (.02 * Math.sin(t * 31) + .014 * Math.sin(t * 47));
  set('Neck', ypr(-chestYaw * .5 + look * .3, -.1 * rear - chestPitch * .4 + nod * .4 + .03 * walk * Math.sin(2 * g + 1.2), -chestRoll * .5));
  set('Neck2', ypr(-chestYaw * .5 + look * .35, -.08 * rear + .1 * roar + nod * .3 + .03 * walk * Math.sin(2 * g + .5), -chestRoll * .5));
  set('Head', ypr(look * .45 + shake, .16 * rear - .3 * roar + nod * .5 - .025 * walk * Math.sin(2 * g + .2), .06 * Math.sin(t * .29) + shake));
  // The sculpt's mouth is open: it hangs a little less open at rest, pants with the breath and gapes to roar.
  set('Jaw', about(X, -.12 + .035 * breath + .3 * roar + .02 * roar * Math.sin(t * 39)));

  // Wings: half folded and riding the body's bounce while walking; in the display they beat, the arm leading
  // and the hand and fingers trailing behind it, the fan opening on the way down and closing on the way up.
  const fold = walk * (1 - flap) * .9, sway = Math.sin(t * .9), stroke = Math.sin(input.beat), late = Math.sin(input.beat - .9), later = Math.sin(input.beat - 1.7);
  const bounce = walk * Math.sin(2 * g + 2.6), bounceLate = walk * Math.sin(2 * g + 1.7);
  for (const [side, m] of [['L', 1], ['R', -1]] as const) {
    // m mirrors the turns about the up and forward axes for the right wing; pitch about the sideways axis is shared.
    const armPitch = (-12 * fold + flap * (8 + 30 * stroke) + 2.5 * bounce + 1.5 * sway * still) * deg;
    const armRoll = (-16 * fold - flap * (8 + 15 * stroke) - 2 * bounce - 1.5 * sway * still) * deg;
    const armYaw = (-10 * fold - flap * 6 * stroke) * deg;
    set(`${side}WingArm`, ypr(m * armYaw, armPitch, m * armRoll));
    set(`${side}WingFore`, ypr(0, (flap * 15 * late + 3 * bounceLate) * deg, m * (8 * fold - flap * 7 * late - 2 * bounceLate) * deg));
    FOLD.forEach((closed, i) => {
      const spread = flap * (5 - i * 1.5) * later, trail = flap * (11 + i * 2) * later;
      set(`${side}Finger${(i + 1) as 1 | 2 | 3 | 4}`, ypr(0, (trail + (3 + i) * bounceLate) * deg, m * (closed * fold + spread + 1.2 * sway * still * (2 - i)) * deg));
    });
  }

  // Tail: a wave that starts at the hips and runs to the tip, growing as it goes; it follows the stride when
  // walking, sways slowly at rest and lashes during the roar.
  const wave = g + t * .9 + rear * 2.5 * Math.sin(t * 5);
  for (let i = 0; i < 8; i++) {
    const amp = ((1.6 + i * .85) * still + (2.6 + i * 1.1) * walk + rear * (1.5 + i * .5)) * deg;
    const yaw = amp * Math.sin(wave - i * .55) - (i === 0 ? hipYaw * .6 : 0);
    const pitch = (.8 + i * .35) * deg * Math.sin(wave * .5 - i * .45) + (i < 3 ? -.03 * rear : 0);
    set(`Tail${(i + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`, ypr(yaw, pitch, 0));
  }
  return out;
}

/** Where a pose puts a leg's ankle in model space, worked back from its bone rotations (for checks). */
export function dragonAnkle(pose: DragonPose, leg: DragonLeg): Vec {
  const spec = LEGS[leg], chain: DragonBone[] = spec.root === 'Hips' ? ['Hips'] : ['Hips', 'Spine', 'Chest'];
  chain.push(spec.upper, spec.lower, spec.foot);
  let at = add(HEAD.Hips, pose.hips), world: Quat = IDENTITY;
  for (let i = 0; i < chain.length - 1; i++) {
    const bone = chain[i], next = chain[i + 1];
    if (!bone || !next) break;
    world = qmul(world, pose.local[bone]);
    at = add(at, turn(world, sub(HEAD[next], HEAD[bone])));
  }
  return at;
}
