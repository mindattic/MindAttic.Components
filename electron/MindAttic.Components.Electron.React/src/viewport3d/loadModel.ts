import { LoaderUtils, LoadingManager, TextureLoader, type AnimationClip, type Material, type Object3D, type Texture } from "three";
import { GLTFLoader, type GLTFLoaderPlugin, type GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { base64Bytes } from "./geometry.js";

export type ModelKind = "gltf" | "obj";

export interface LoadModelOptions {
  /** The file's format. Default: by its extension (.gltf and .glb, or .obj). */
  readonly kind?: ModelKind;
  readonly signal?: AbortSignal;
  /**
   * Called once for every glTF material in use, before the model is handed over; its `extras` are in `material.userData`.
   * `texture` loads one of the file's textures by index, for an app whose extras name some: whoever keeps it disposes it.
   */
  readonly onMaterial?: (material: Material, texture: (index: number) => Promise<Texture>) => void | Promise<void>;
}

export interface LoadedModel {
  readonly object: Object3D;
  /** glTF clips, for a THREE.AnimationMixer stepped from `onFrame`; none for OBJ. */
  readonly animations: readonly AnimationClip[];
}

/** The format a model URL's extension names, or undefined for any other. */
export function modelKind(url: string): ModelKind | undefined {
  const extension = /\.([a-z0-9]+)(?:[?#]|$)/i.exec(url)?.[1]?.toLowerCase();
  return extension === "gltf" || extension === "glb" ? "gltf" : extension === "obj" ? "obj" : undefined;
}

/** The material libraries an OBJ file names. */
export function materialLibraries(obj: string): string[] {
  return [...obj.matchAll(/^[ \t]*mtllib[ \t]+(.+?)[ \t]*\r?$/gm)].map((match) => (match[1] ?? "").replaceAll("\\", "/"));
}

async function read(url: string, signal: AbortSignal | undefined): Promise<Response> {
  const response = await fetch(url, signal ? { signal } : {});
  if (!response.ok) throw new Error(`Couldn't read ${url}: ${String(response.status)}`);
  return response;
}

/**
 * Reads what is embedded in a glTF file without fetch(): the kit's Content-Security-Policy lets the page fetch its own
 * origin only, while the stock loader fetches embedded images as blob: URLs and embedded buffers as data: URLs.
 */
function embeddedData(parser: GLTFParser): GLTFLoaderPlugin {
  // An <img> may load blob: and data: URLs under that policy.
  parser.textureLoader = new TextureLoader(parser.options.manager);
  parser.textureLoader.setCrossOrigin(parser.options.crossOrigin);
  const fetchBuffer = parser.loadBuffer.bind(parser);
  parser.loadBuffer = (index) => {
    const { uri } = (parser.json as { buffers: { uri?: string }[] }).buffers[index] ?? {};
    const base64 = /^data:[^,]*;base64,/.exec(uri ?? "")?.[0];
    return uri !== undefined && base64 !== undefined ? Promise.resolve(base64Bytes(uri.slice(base64.length))) : fetchBuffer(index);
  };
  return { name: "MINDATTIC_embedded_data" };
}

async function loadGltf(url: string, base: string, { signal, onMaterial }: LoadModelOptions): Promise<LoadedModel> {
  const data = await (await read(url, signal)).arrayBuffer();
  const gltf = await new GLTFLoader().register(embeddedData).parseAsync(data, base);
  if (onMaterial) {
    const materials = new Set<Material>();
    gltf.scene.traverse((node) => {
      const { material } = node as { material?: Material | Material[] };
      for (const one of [material ?? []].flat()) materials.add(one);
    });
    const texture = (index: number) => gltf.parser.getDependency("texture", index) as Promise<Texture>;
    await Promise.all([...materials].map(async (material) => { await onMaterial(material, texture); }));
  }
  return { object: gltf.scene, animations: gltf.animations };
}

async function loadObj(url: string, base: string, signal: AbortSignal | undefined): Promise<LoadedModel> {
  const text = await (await read(url, signal)).text();
  const manager = new LoadingManager();
  let loading = false;
  const texturesDone = new Promise<void>((resolve) => {
    manager.onStart = () => { loading = true; };
    manager.onLoad = () => { resolve(); };
  });
  const loader = new OBJLoader(manager);
  const libraries = await Promise.all(
    materialLibraries(text).map(async (name) => {
      try {
        return await (await read(base + name, signal)).text();
      } catch (error) {
        signal?.throwIfAborted();
        // A model without its materials still shows, in the loader's plain grey.
        console.warn(error instanceof Error ? error.message : error);
        return "";
      }
    }),
  );
  if (libraries.some(Boolean)) {
    const materials = new MTLLoader(manager).parse(libraries.join("\n").replaceAll("\\", "/"), base);
    materials.preload();
    loader.setMaterials(materials);
  }
  const object = loader.parse(text);
  if (loading) await texturesDone;
  return { object, animations: [] };
}

/**
 * Loads a glTF, GLB or OBJ file (with its MTL materials) and everything it refers to, by URL: an app names a media root
 * in `createApp({ media })` and passes `app://<name>/media/<root>/<path>`. Rejects when the file can't be read or
 * parsed. Draco, meshopt and KTX2 compression need decoders the kit doesn't carry; such a file rejects too.
 */
export async function loadModel(url: string, options: LoadModelOptions = {}): Promise<LoadedModel> {
  const { kind = modelKind(url), signal } = options;
  if (kind === undefined) throw new Error(`Not a glTF, GLB or OBJ file: ${url}`);
  const base = LoaderUtils.extractUrlBase(url);
  const model = await (kind === "gltf" ? loadGltf(url, base, options) : loadObj(url, base, signal));
  signal?.throwIfAborted();
  return model;
}
