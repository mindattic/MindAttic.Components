// Viewport3D's fly camera (M.COMP-T732). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-react, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vector3 } from "three";
import { FlyMotion, flyInput, flySpeed, isFlyKey, lookView } from "../dist/viewport3d/fly.js";

const view = { position: new Vector3(0, 2, 10), target: new Vector3(0, 2, 0) };
const fly = (motion: FlyMotion, from: typeof view, keys: string[], seconds: number, floor?: number) => {
  let at = from;
  for (let t = 0; t < seconds; t += 1 / 60) at = motion.step(at, flyInput(keys, false, false), 3, 1 / 60, floor);
  return at;
};

test("opposite keys cancel, and only the fly keys count", () => {
  assert.deepEqual(flyInput(["KeyW", "KeyS", "KeyD", "KeyX"], false, true), { forward: 0, right: 1, up: 0, boost: false, fine: true });
  assert.equal(isFlyKey("KeyX"), false);
});

test("W flies along the view, keeping its direction, and letting go comes to a stop", () => {
  const motion = new FlyMotion();
  const there = fly(motion, view, ["KeyW"], 1);
  assert.ok(there.position.z < 8 && there.position.z > 6.9);
  assert.ok(Math.abs(there.position.distanceTo(there.target) - 10) < 1e-6);
  assert.equal(motion.moving, true);
  fly(motion, there, [], 2);
  assert.equal(motion.moving, false);
});

test("the floor stops the way down", () => {
  assert.equal(fly(new FlyMotion(), view, ["KeyQ"], 3, 0.5).position.y, 0.5);
});

test("looking turns about the camera and stops short of straight up", () => {
  const right = lookView(view, 100, 0);
  assert.deepEqual(right.position.toArray(), view.position.toArray());
  assert.ok(right.target.x > 0);
  const up = lookView(view, 0, -100000);
  assert.ok(up.target.y > view.position.y && Math.hypot(up.target.x, up.target.z - 10) > 0.1);
});

test("the speed follows the distance, with a floor of the model's size", () => {
  assert.ok(flySpeed(100, 1) > flySpeed(10, 1));
  assert.ok(flySpeed(0, 10) > 0);
});
