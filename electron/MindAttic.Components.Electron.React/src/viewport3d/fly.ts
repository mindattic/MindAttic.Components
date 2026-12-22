import { MathUtils, Vector3 } from "three";
import type { CameraView } from "./camera.js";

/** What the fly keys ask for: each axis from -1 to 1. */
export interface FlyInput {
  readonly forward: number;
  readonly right: number;
  readonly up: number;
  /** Shift: six times the speed. */
  readonly boost: boolean;
  /** Ctrl: a creep. */
  readonly fine: boolean;
}

export const MIN_FLY_SPEED = 0.05;
export const MAX_FLY_SPEED = 20;

const LOOK_PER_PIXEL = MathUtils.degToRad(0.12);
const MAX_PITCH = MathUtils.degToRad(89);
const UP = new Vector3(0, 1, 0);
/** How fast the velocity follows the keys, per second. */
const RESPONSE = 7;

/** W A S D along and across the view, E up, Q or C down, by `KeyboardEvent.code`, so they stay in place on any layout. */
const KEYS: Readonly<Record<string, readonly [axis: "forward" | "right" | "up", sign: 1 | -1]>> = {
  KeyW: ["forward", 1],
  KeyS: ["forward", -1],
  KeyD: ["right", 1],
  KeyA: ["right", -1],
  KeyE: ["up", 1],
  KeyQ: ["up", -1],
  KeyC: ["up", -1],
};

export function isFlyKey(code: string): boolean {
  return Object.hasOwn(KEYS, code);
}

/** The input a set of held keys makes. */
export function flyInput(held: Iterable<string>, boost: boolean, fine: boolean): FlyInput {
  const sum = { forward: 0, right: 0, up: 0 };
  for (const code of held) {
    const key = KEYS[code];
    if (key) sum[key[0]] += key[1];
  }
  const clamp = (value: number) => MathUtils.clamp(value, -1, 1);
  return { forward: clamp(sum.forward), right: clamp(sum.right), up: clamp(sum.up), boost, fine };
}

/**
 * The base speed in units a second for the nearest model, `distance` away and `size` across: fast from afar, a creep
 * along a surface, and inside a model a share of its size, so it never stops.
 */
export function flySpeed(distance: number, size: number): number {
  return 0.9 * Math.max(distance, 0.15 * size, 0.002);
}

/** Turns the view about the camera for a pointer that moved `dx`, `dy` px, short of straight up and down. */
export function lookView(view: CameraView, dx: number, dy: number): CameraView {
  const look = view.target.clone().sub(view.position);
  const length = Math.max(look.length(), 1e-6);
  look.divideScalar(length);
  const yaw = Math.atan2(look.x, look.z) - dx * LOOK_PER_PIXEL;
  const pitch = MathUtils.clamp(Math.asin(MathUtils.clamp(look.y, -1, 1)) - dy * LOOK_PER_PIXEL, -MAX_PITCH, MAX_PITCH);
  look.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  return { position: view.position.clone(), target: view.position.clone().addScaledVector(look, length) };
}

/** A camera that flies with the keys, easing in and out of speed. */
export class FlyMotion {
  private readonly velocity = new Vector3();

  get moving(): boolean {
    return this.velocity.lengthSq() > 0;
  }

  stop(): void {
    this.velocity.set(0, 0, 0);
  }

  /** The view after `seconds` of `input` at `speed` units a second. It never goes below `floor`. */
  step(view: CameraView, input: FlyInput, speed: number, seconds: number, floor = -Infinity): CameraView {
    const forward = view.target.clone().sub(view.position).normalize();
    const right = new Vector3().crossVectors(forward, UP);
    if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
    right.normalize();
    const up = new Vector3().crossVectors(right, forward);
    const pace = speed * (input.boost ? 6 : 1) * (input.fine ? 0.15 : 1);
    const wanted = new Vector3()
      .addScaledVector(forward, input.forward)
      .addScaledVector(right, input.right)
      .addScaledVector(up, input.up)
      .clampLength(0, 1)
      .multiplyScalar(pace);
    const idle = wanted.lengthSq() === 0;
    this.velocity.lerp(wanted, 1 - Math.exp(-seconds * RESPONSE));
    if (idle && this.velocity.length() < pace * 0.002) this.stop();
    const by = this.velocity.clone().multiplyScalar(seconds);
    if (view.position.y + by.y < floor) {
      by.y = floor - view.position.y;
      this.velocity.y = Math.max(this.velocity.y, 0);
    }
    return { position: view.position.clone().add(by), target: view.target.clone().add(by) };
  }
}
