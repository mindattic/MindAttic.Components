// Viewport3D's WPF look (M.COMP-T768). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-react, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BoxGeometry,
  DataTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  Points,
  PointsMaterial,
  SRGBColorSpace,
  type Material,
  type ShaderMaterial,
  type Texture,
  type Vector2,
  type WebGLRenderer,
} from "three";
import { disposeObject } from "../dist/viewport3d/dispose.js";
import { WpfLook, setWpfSurface, wpfSurface } from "../dist/viewport3d/wpfLook.js";

const renderer = { getPixelRatio: () => 2, getSize: (to: Vector2) => to.set(100, 80) } as unknown as WebGLRenderer;
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-3, `${actual} is not ${expected}`);
const box = <M extends Material>(material: M) => new Mesh<BoxGeometry, M>(new BoxGeometry(), material);

/** The material an object has while `look` draws it. */
function drawn(look: WpfLook, object: { material: Material | Material[] }, root: Group): ShaderMaterial {
  let during: Material | Material[] | undefined;
  look.draw(renderer, [root], () => { during = object.material; });
  return during as ShaderMaterial;
}

const value = (material: ShaderMaterial, name: string): unknown => material.uniforms[name]?.value;

function disposals(target: { addEventListener(type: "dispose", listener: () => void): void }): () => number {
  let count = 0;
  target.addEventListener("dispose", () => { count++; });
  return () => count;
}

test("a lit material is swapped only for the draw, also when the draw throws", () => {
  const mesh = box(new MeshStandardMaterial({ color: "#804020", opacity: 0.5 }));
  const own = mesh.material;
  const root = new Group().add(mesh);
  const look = new WpfLook({});
  const stand = drawn(look, mesh, root);
  assert.notEqual(stand, own);
  assert.equal(mesh.material, own);
  const diffuse = value(stand, "diffuse") as { x: number; y: number; z: number; w: number };
  near(diffuse.x, 0x80 / 255);
  near(diffuse.y, 0x40 / 255);
  near(diffuse.w, 0.5);
  assert.throws(() => { look.draw(renderer, [root], () => { throw new Error("lost"); }); }, /lost/);
  assert.equal(mesh.material, own);
});

test("a surface's numbers win, and what it leaves out comes from the material", () => {
  const mesh = box(new MeshStandardMaterial({ color: "#ffffff", emissive: "#404040", depthWrite: false }));
  const root = new Group().add(mesh);
  const look = new WpfLook({});
  assert.equal(drawn(look, mesh, root).depthWrite, false);
  setWpfSurface(mesh.material, { diffuse: [0.1, 0.2, 0.3, 0.4], shininess: 7 });
  const stand = drawn(look, mesh, root);
  assert.equal((value(stand, "diffuse") as { z: number }).z, 0.3);
  assert.equal(value(stand, "shininess"), 7);
  near((value(stand, "emissive") as { x: number }).x, 0x40 / 255);
  assert.equal(value(stand, "ownAmbient"), 1);
  assert.equal(stand.depthWrite, true);
  setWpfSurface(mesh.material, undefined);
  assert.equal(wpfSurface(mesh.material), undefined);
});

test("unlit and patched materials are left alone, one with a surface is lit", () => {
  const basic = box(new MeshBasicMaterial());
  const patched = box(new MeshStandardMaterial());
  patched.material.onBeforeCompile = () => undefined;
  const root = new Group().add(basic, patched);
  const look = new WpfLook({});
  assert.equal(drawn(look, basic, root), basic.material);
  assert.equal(drawn(look, patched, root), patched.material);
  setWpfSurface(basic.material, {});
  assert.notEqual(drawn(look, basic, root), basic.material);
});

test("points take the surface's size in px of the screen", () => {
  const points = new Points(new BoxGeometry(), new PointsMaterial({ size: 3 }));
  setWpfSurface(points.material, { size: 5 });
  assert.equal(value(drawn(new WpfLook({}), points, new Group().add(points)), "size"), 10);
});

test("sRGB textures are read unconverted, follow changes and compile again only when needed", () => {
  const picture = () => {
    const texture = new DataTexture(new Uint8Array([1, 2, 3, 255]), 1, 1);
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  };
  const mesh = box(new MeshStandardMaterial());
  const root = new Group().add(mesh);
  const look = new WpfLook({});
  const plain = drawn(look, mesh, root).version;
  const first = (mesh.material.map = picture());
  const stand = drawn(look, mesh, root);
  const copy = value(stand, "map") as Texture;
  assert.equal(copy.colorSpace, NoColorSpace);
  assert.equal(copy.source, first.source);
  assert.ok(stand.version > plain);
  const { version } = copy;
  const compiled = stand.version;
  drawn(look, mesh, root);
  assert.equal(copy.version, version);
  first.needsUpdate = true;
  drawn(look, mesh, root);
  assert.ok(copy.version > version);
  const freed = disposals(copy);
  mesh.material.map = picture();
  assert.notEqual(value(drawn(look, mesh, root), "map"), copy);
  assert.equal(freed(), 1);
  assert.equal(stand.version, compiled);
});

test("changed lights reach every material, and another number of them compiles again", () => {
  const mesh = box(new MeshStandardMaterial());
  const root = new Group().add(mesh);
  const look = new WpfLook({ ambient: "#ff0000", directional: [{ color: "#ffffff", direction: { x: 0, y: -2, z: 0 }, intensity: 0.5 }] });
  const stand = drawn(look, mesh, root);
  assert.deepEqual((value(stand, "toLights") as { y: number }[]).map(({ y }) => y), [1]);
  near((value(stand, "directionalColors") as { x: number }[])[0]?.x ?? NaN, 0.5);
  near((value(stand, "ambientColor") as { x: number }).x, 1);
  const { version } = stand;
  look.setLights({});
  assert.equal(drawn(look, mesh, root), stand);
  assert.ok(stand.version > version);
  assert.equal(stand.defines.DIRECTIONAL_LIGHTS, 0);
  assert.equal((value(stand, "ambientColor") as { x: number }).x, 0);
});

test("what it made goes with the app's material, when the object leaves, and with the look", () => {
  const look = new WpfLook({});
  const root = new Group();
  const add = () => {
    const mesh = box(new MeshStandardMaterial());
    root.add(mesh);
    return { mesh, freed: disposals(drawn(look, mesh, root)) };
  };
  const disposed = add();
  disposed.mesh.material.dispose();
  assert.equal(disposed.freed(), 1);
  root.clear();
  const removed = add();
  root.clear();
  look.draw(renderer, [root], () => undefined);
  assert.equal(removed.freed(), 1);
  const shown = add();
  look.dispose();
  assert.equal(shown.freed(), 1);
});

test("disposeObject frees a surface's specular map", () => {
  const mesh = box(new MeshStandardMaterial());
  const specularMap = new DataTexture(new Uint8Array(4), 1, 1);
  setWpfSurface(mesh.material, { specularMap });
  const freed = disposals(specularMap);
  disposeObject(mesh);
  assert.equal(freed(), 1);
});
