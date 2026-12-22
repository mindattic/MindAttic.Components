// Viewport3D's camera maths (M.COMP-T728). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-react, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Box3, Group, Mesh, BoxGeometry, PerspectiveCamera, Vector3 } from "three";
import { boundsOf, clipPlanes, frameBox, markDecor, orbitView, panView, verticalFov, zoomView } from "../dist/viewport3d/camera.js";

const box = new Box3(new Vector3(-4, -1, -10), new Vector3(4, 3, 10));
const near = (actual: number, expected: number, within = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= within, `${actual} is not ${expected}`);

function corners(b: Box3): Vector3[] {
  return Array.from({ length: 8 }, (_, i) => new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));
}

test("a horizontal field of view becomes the vertical one for the aspect", () => {
  assert.equal(verticalFov(40, "vertical", 2), 40);
  near(verticalFov(40, "horizontal", 1), 40);
  near(Math.tan((verticalFov(40, "horizontal", 2) * Math.PI) / 360) * 2, Math.tan((40 * Math.PI) / 360));
});

for (const fit of ["box", "sphere"] as const) {
  for (const aspect of [0.5, 1, 2.5]) {
    test(`framing by ${fit} at aspect ${aspect} keeps every corner in view`, () => {
      const view = frameBox(box, 40, aspect, { fit });
      assert.ok(view);
      const camera = new PerspectiveCamera(40, aspect, 0.01, 1000);
      camera.position.copy(view.position);
      camera.lookAt(view.target);
      camera.updateMatrixWorld();
      for (const corner of corners(box)) {
        const at = corner.project(camera);
        assert.ok(Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1, `${at.x}, ${at.y}`);
      }
    });
  }
}

test("framing looks along the direction asked for, and an empty box frames nothing", () => {
  const view = frameBox(box, 40, 1, { direction: { x: 0, y: 0, z: 2 } });
  assert.ok(view);
  near(view.position.x, view.target.x);
  near(view.position.y, view.target.y);
  assert.ok(view.position.z > view.target.z);
  assert.equal(frameBox(new Box3(), 40, 1), undefined);
});

test("orbiting keeps the distance and stops short of the poles", () => {
  const view = { position: new Vector3(0, 3, 10), target: new Vector3(0, 1, 0) };
  const turned = orbitView(view, 1, 0.3);
  near(turned.position.distanceTo(turned.target), view.position.distanceTo(view.target));
  const over = orbitView(view, 0, -10);
  assert.ok(over.position.y > over.target.y && Math.hypot(over.position.x, over.position.z) > 0);
});

test("panning by the view's height moves the target by what the view shows", () => {
  const view = { position: new Vector3(0, 0, 10), target: new Vector3() };
  const moved = panView(view, 0, 500, 40, 500);
  near(moved.target.y, 20 * Math.tan((20 * Math.PI) / 180));
  near(moved.position.z, 10);
});

test("zooming about a point leaves that point where it was on screen", () => {
  const view = { position: new Vector3(0, 0, 10), target: new Vector3() };
  const at = new Vector3(2, 1, 0);
  const closer = zoomView(view, 0.5, at);
  near(closer.position.distanceTo(closer.target), 5);
  near((at.x - closer.position.x) / (closer.position.z - at.z), 0.2);
});

test("the clip planes hold the scene from outside and inside", () => {
  for (const position of [new Vector3(0, 0, 50), new Vector3()]) {
    const planes = clipPlanes(position, box);
    assert.ok(planes.near > 0 && planes.near < planes.far);
    for (const corner of corners(box)) assert.ok(corner.distanceTo(position) < planes.far);
  }
});

test("decoration is left out of the bounds unless asked for", () => {
  const model = new Group().add(new Mesh(new BoxGeometry(2, 2, 2)));
  const grid = markDecor(new Mesh(new BoxGeometry(50, 0.1, 50)));
  near(boundsOf([model, grid]).max.x, 1);
  near(boundsOf([model, grid], { decor: true }).max.x, 25);
});
