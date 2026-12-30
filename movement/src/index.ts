/**
 * Public entry point for the Shen procedural swimming engine.
 * Re-exports the simulation with standard graphics/animation terminology alongside original names.
 */
export {
  Shen,
  type ShenOptions,
  type Solid as Collider,
  type Solid,
  type Wishes as Controls,
  type Wishes,
  type Reaching as ReachTarget,
  type Reaching,
} from './shen.ts';
export { unpack as unpackCreature, type Creature } from './creature.ts';
export { RIPPLE as DEFAULT_FIN_WAVE, type Ripple as FinWave, type Ripple } from './nerve.ts';
export { WHIMS as DEFAULT_IDLE_MOTION, type Whims as IdleMotion, type Whims } from './whims.ts';
export { HABITS as DEFAULT_LIMB_HABITS, type Habits as LimbHabits, type Habits } from './limb-nerve.ts';
export { type Station as PathWaypoint, type Station } from './path.ts';
export { type Current as WaterField, type Current, STILL } from './water.ts';
export { type Vec as Vec3, type Vec } from './vec.ts';
