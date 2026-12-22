// Viewport3D's picking and drag maths (M.COMP-T731). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-react, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BoxGeometry, Group, Mesh, Ray, Raycaster, Vector3 } from "three";
import { markDecor } from "../dist/viewport3d/camera.js";
import { axisDrag, axisParameter, planeDrag, planeHit } from "../dist/viewport3d/drag.js";
import { pickHits } from "../dist/viewport3d/pick.js";

const ray = (origin: [number, number, number], toward: [number, number, number]) =>
  new Ray(new Vector3(...origin), new Vector3(...toward).sub(new Vector3(...origin)).normalize());
const at = (actual: Vector3 | undefined, expected: [number, number, number]) => {
  assert.ok(actual);
  assert.ok(actual.distanceTo(new Vector3(...expected)) < 1e-6, `${actual.toArray().join(", ")} is not ${expected.join(", ")}`);
};

const FORWARD = new Vector3(0, 0, -1);

test("a ray meets a plane in front of it, and not one behind or beside it", () => {
  at(planeHit(ray([0, 0, 10], [1, 2, 0]), new Vector3(), FORWARD), [1, 2, 0]);
  assert.equal(planeHit(ray([0, 0, 10], [0, 0, 20]), new Vector3(), FORWARD), undefined);
  assert.equal(planeHit(ray([0, 0, 10], [1, 0, 10]), new Vector3(), FORWARD), undefined);
});

test("a point dragged across the view keeps the offset it was grabbed at", () => {
  const drag = planeDrag(ray([0, 0, 10], [0.2, 0, 0]), new Vector3(0, 0, 0), FORWARD);
  at(drag(ray([0, 0, 10], [0.2, 0, 0])), [0, 0, 0]);
  at(drag(ray([0, 0, 10], [3.2, 1, 0])), [3, 1, 0]);
});

test("the nearest point on an axis, and a drag along it that never leaves it", () => {
  const axis = new Vector3(-2, 0, 0);
  const s = axisParameter(ray([0, 0, 10], [3, 4, 0]), new Vector3(1, 0, 0), axis);
  assert.ok(s !== undefined && Math.abs(s + 2) < 0.7);
  assert.equal(axisParameter(ray([0, 0, 10], [0, 0, 0]), new Vector3(), new Vector3(0, 0, 1)), undefined);
  const drag = axisDrag(ray([0, 0, 10], [1.5, 0, 0]), new Vector3(1, 0, 0), axis);
  at(drag(ray([0, 0, 10], [4.5, 0, 0])), [4, 0, 0]);
  const off = drag(ray([0, 0, 10], [4.5, 5, 0]));
  assert.ok(off && off.y === 0 && off.z === 0);
});

test("picking sees through what is in front, ranks hits, and skips hidden objects and decoration", () => {
  const cube = (z: number, name: string) => {
    const mesh = new Mesh(new BoxGeometry(1, 1, 1));
    mesh.position.z = z;
    mesh.name = name;
    return mesh;
  };
  const hull = cube(5, "hull");
  const handle = cube(0, "handle");
  const hidden = cube(2, "hidden");
  hidden.visible = false;
  const roots = [new Group().add(hull, handle), hidden, markDecor(cube(3, "grid"))];
  for (const root of roots) root.updateMatrixWorld(true);
  const raycaster = new Raycaster(new Vector3(0, 0, 10), new Vector3(0, 0, -1));
  const names = (hits: { object: { name: string } }[]) => [...new Set(hits.map((hit) => hit.object.name))];
  assert.deepEqual(names(pickHits(raycaster, roots)), ["hull", "handle"]);
  assert.deepEqual(names(pickHits(raycaster, roots, (hit) => (hit.object === handle ? 0 : 1))), ["handle", "hull"]);
  assert.deepEqual(names(pickHits(raycaster, roots, (hit) => (hit.object === hull ? undefined : 0))), ["handle"]);
});
