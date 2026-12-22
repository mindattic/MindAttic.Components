// Viewport3D's models and shapes (M.COMP-T729). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-react, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BoxGeometry, Mesh, Vector3 } from "three";
import { boundsOf, isDecor } from "../dist/viewport3d/camera.js";
import { edgeIndices, geometryFromBuffers } from "../dist/viewport3d/geometry.js";
import { lineUp, placeBeside } from "../dist/viewport3d/lineUp.js";
import { loadModel, materialLibraries, modelKind } from "../dist/viewport3d/loadModel.js";
import { arrowGeometry, fireConeGeometry, grid } from "../dist/viewport3d/shapes.js";

const base64 = (data: Float32Array | Uint32Array) => Buffer.from(data.buffer).toString("base64");
const near = (actual: number, expected: number, within = 1e-5) =>
  assert.ok(Math.abs(actual - expected) <= within, `${actual} is not ${expected}`);

test("base64 buffers and typed arrays make the same geometry", () => {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const indices = new Uint32Array([0, 1, 2]);
  const sent = geometryFromBuffers({ positions: base64(positions), indices: base64(indices) });
  const local = geometryFromBuffers({ positions, indices });
  assert.deepEqual([...sent.getAttribute("position").array], [...local.getAttribute("position").array]);
  assert.deepEqual([...(sent.index?.array ?? [])], [0, 1, 2]);
  assert.equal(sent.getAttribute("normal").getZ(0), 1);
});

test("an edge two triangles share is drawn once", () => {
  assert.equal(edgeIndices([0, 1, 2, 2, 1, 3], 4).length, 5 * 2);
});

test("an arrow runs from its start for its length along its direction", () => {
  const arrow = arrowGeometry({ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: -4 }, 2, 0.05);
  arrow.computeBoundingBox();
  near(arrow.boundingBox?.max.z ?? NaN, 3);
  near(arrow.boundingBox?.min.z ?? NaN, 1);
  assert.equal(arrowGeometry({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 1, 0.1).getAttribute("position"), undefined);
});

for (const half of [30, 120]) {
  test(`a ${half} degree fire cone stays within its angle and length`, () => {
    const cone = fireConeGeometry({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, half, 5);
    const position = cone.getAttribute("position");
    let widest = 0;
    for (let i = 0; i < position.count; i++) {
      const at = new Vector3().fromBufferAttribute(position, i);
      if (at.length() < 1e-4) continue;
      near(at.length(), 5, 1e-3);
      widest = Math.max(widest, at.angleTo(new Vector3(1, 0, 0)));
    }
    near((widest * 180) / Math.PI, half, 0.1);
  });
}

test("a grid is decoration", () => {
  assert.equal(isDecor(grid({ center: { x: 0, y: 0, z: 0 }, extent: 10, minor: 1 })), true);
});

test("models line up on the floor without touching, and one that joins moves none of the others", () => {
  const boxes = [1, 4, 2].map((side) => new Mesh(new BoxGeometry(side, side, side)));
  lineUp(boxes);
  for (const [i, box] of boxes.entries()) {
    const at = boundsOf([box]);
    near(at.min.y, 0);
    const previous = boxes[i - 1];
    if (previous) assert.ok(at.min.x > boundsOf([previous]).max.x);
  }
  const before = boxes.map((box) => box.position.x);
  const late = new Mesh(new BoxGeometry(1, 1, 1));
  placeBeside(late, boxes);
  assert.deepEqual(boxes.map((box) => box.position.x), before);
  assert.ok(boundsOf([late]).min.x > boundsOf(boxes).max.x);
});

test("a model's format comes from its extension, and any other file is refused", async () => {
  assert.equal(modelKind("app://studio/media/kit/ship.GLB"), "gltf");
  assert.equal(modelKind("a/b.obj?v=2"), "obj");
  await assert.rejects(loadModel("ship.fbx"), /Not a glTF/);
});

test("an OBJ's material libraries are found, spaces and backslashes included", () => {
  assert.deepEqual(materialLibraries("# x\nmtllib my ship.mtl\r\nv 0 0 0\nmtllib mats\\b.mtl\n"), ["my ship.mtl", "mats/b.mtl"]);
});
