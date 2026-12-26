import { describe, expect, it } from 'vitest';
import { createDragonPose, dragonAnkle, dragonFoot, dragonPose, DRAGON_STANCE, type DragonLeg } from '@/game/dragon-pose';
import { createDragon, stepDragon, DRAGON_PATROL, DRAGON_STRIDE_UNITS } from '@/game/sim/dragon';

const LEGS: DragonLeg[] = ['LH', 'LF', 'RH', 'RF'];
const TAU = Math.PI * 2;

describe('dragon walk', () => {
  it('keeps a planted foot on its spot: it moves back exactly as far as the body walks forward', () => {
    for (const leg of LEGS) {
      const offset = { LH: 0, LF: .25, RH: .5, RF: .75 }[leg];
      const a = dragonFoot(leg, (offset + .1) * TAU, 1, 1, DRAGON_STRIDE_UNITS), b = dragonFoot(leg, (offset + .4) * TAU, 1, 1, DRAGON_STRIDE_UNITS);
      expect(a.at[2] - b.at[2]).toBeCloseTo(.3 * DRAGON_STRIDE_UNITS, 6);
      expect(a.at[1]).toBe(b.at[1]);
    }
  });

  it('has at most one foot in the air at a time', () => {
    for (let i = 0; i < 200; i++) {
      const gait = i / 200 * TAU;
      const lifted = LEGS.filter(leg => dragonFoot(leg, gait, 1, 1, DRAGON_STRIDE_UNITS).at[1] > dragonFoot(leg, 0, 0, 1, DRAGON_STRIDE_UNITS).at[1] + 1e-6);
      expect(lifted.length).toBeLessThanOrEqual(1);
    }
    expect(DRAGON_STANCE).toBeGreaterThanOrEqual(.74);
  });

  it('reaches every foot target with the leg bones through the whole cycle', () => {
    const pose = createDragonPose();
    for (let i = 0; i < 120; i++) {
      const gait = i / 120 * TAU;
      dragonPose({ gait, walk: 1, travel: 1, time: i * .1, rear: 0, flap: 0, beat: 0, roar: 0 }, DRAGON_STRIDE_UNITS, pose);
      for (const leg of LEGS) {
        const want = dragonFoot(leg, gait, 1, 1, DRAGON_STRIDE_UNITS).at, got = dragonAnkle(pose, leg);
        expect(Math.hypot(got[0] - want[0], got[1] - want[1], got[2] - want[2])).toBeLessThan(.004);
      }
    }
  });
});

describe('dragon beat', () => {
  it('walks its beat, displaying its wings once at each stop', () => {
    const s = createDragon();
    const seen = new Set<number>();
    for (let i = 0; i < 60 * 240 && s.displays < DRAGON_PATROL.length + 1; i++) {
      if (stepDragon(s, 1 / 60)) seen.add(s.waypoint);
    }
    expect(s.displays).toBe(DRAGON_PATROL.length + 1);
    expect(seen.size).toBe(DRAGON_PATROL.length);
  });
});
