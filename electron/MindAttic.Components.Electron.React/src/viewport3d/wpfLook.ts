import {
  Color,
  NoColorSpace,
  ShaderMaterial,
  TangentSpaceNormalMap,
  Vector2,
  Vector3,
  Vector4,
  type Material,
  type MeshPhongMaterial,
  type MeshStandardMaterial,
  type Object3D,
  type PointsMaterial,
  type Texture,
  type WebGLRenderer,
} from "three";
import type { LightRig } from "./lights.js";

/**
 * How a viewport lights and blends: `"standard"` is three.js's own materials, in linear light. `"wpf"` works on the
 * colours as the screen shows them, as WPF's 3D views (HelixToolkit) do, so a model looks as it did there.
 */
export type MaterialMode = "standard" | "wpf";

/**
 * A material's numbers for the `"wpf"` mode, colours as the screen shows them (sRGB, 0 to 1) and not three.js's linear
 * ones. What is left out comes from the three.js material. Textures, alpha test, transparency, side and vertex colours are
 * always the three.js material's own.
 */
export interface WpfSurface {
  /** Red, green, blue and alpha, multiplied by the colour map and the vertex colours. Default: `color` and `opacity`. */
  readonly diffuse?: readonly number[];
  /**
   * What the ambient light is multiplied by; neither map nor vertex colour changes it. Default: the surface's own colour,
   * maps and vertex colours included.
   */
  readonly ambient?: readonly number[];
  /** The highlight's colour. Default: a Phong material's `specular`, black for any other. */
  readonly specular?: readonly number[];
  /** The highlight's exponent: higher is smaller. Default: a Phong material's `shininess`, else 30. */
  readonly shininess?: number;
  /** Multiplies `specular`. Default: a Phong material's `specularMap`. `disposeObject` frees it with the material. */
  readonly specularMap?: Texture | null;
  /** Multiplied by the emission map and added to the lit colour. Default: `emissive` times `emissiveIntensity`. */
  readonly emissive?: readonly number[];
  /** A point's size in px at any distance. Default: the points material's own `size`. Lines are 1 px wide in WebGL. */
  readonly size?: number;
  /** Whether it hides what is drawn after it. Default true, blended or not, as in WPF. */
  readonly depthWrite?: boolean;
}

const surfaces = new WeakMap<Material, WpfSurface>();

/**
 * Gives a material its numbers for the `"wpf"` mode; undefined takes them away. They belong to this one material, not to its
 * clones. Change a shown material by giving it a new surface, then call the viewport's `requestRender`.
 */
export function setWpfSurface(material: Material, surface: WpfSurface | undefined): void {
  if (surface) surfaces.set(material, surface);
  else surfaces.delete(material);
}

/** What `setWpfSurface` gave a material. */
export function wpfSurface(material: Material): WpfSurface | undefined {
  return surfaces.get(material);
}

const DISPLAY = /* glsl */ `
vec3 display(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}`;

// Vertex colours are turned into display colours before they are interpolated.
const VERTEX_COLOR = /* glsl */ `
  #include <color_vertex>
  #include <morphcolor_vertex>
  #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
    vColor.rgb = display(vColor.rgb);
  #endif`;

const LIT_VERTEX = /* glsl */ `
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
varying vec3 vWorld;
varying vec3 vNormalWorld;
#ifdef USE_TANGENT
  varying vec3 vTangentWorld;
  varying vec3 vBitangentWorld;
#endif
${DISPLAY}
void main() {
  #include <uv_vertex>
  #include <morphinstance_vertex>
  ${VERTEX_COLOR}
  #include <batching_vertex>
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  mat4 world = modelMatrix;
  #ifdef USE_BATCHING
    world = world * batchingMatrix;
  #endif
  #ifdef USE_INSTANCING
    world = world * instanceMatrix;
  #endif
  // The world matrix itself, not its inverse transpose: that is what WPF turns normals by, skewed models included.
  mat3 turn = mat3(world);
  vNormalWorld = normalize(turn * objectNormal);
  #ifdef USE_TANGENT
    vTangentWorld = normalize(turn * objectTangent);
    vBitangentWorld = normalize(turn * (cross(objectNormal, objectTangent) * tangent.w));
  #endif
  vec4 at = world * vec4(transformed, 1.0);
  vWorld = at.xyz;
  gl_Position = projectionMatrix * viewMatrix * at;
}`;

const LIT_FRAGMENT = /* glsl */ `
#include <common>
#include <uv_pars_fragment>
#include <color_pars_fragment>
#include <alphatest_pars_fragment>
varying vec3 vWorld;
varying vec3 vNormalWorld;
#ifdef USE_TANGENT
  varying vec3 vTangentWorld;
  varying vec3 vBitangentWorld;
#endif
uniform vec4 diffuse;
uniform vec3 ambient;
uniform float ownAmbient;
uniform vec3 specular;
uniform float shininess;
uniform vec3 emissive;
uniform vec3 ambientColor;
#if DIRECTIONAL_LIGHTS > 0
  uniform vec3 directionalColors[DIRECTIONAL_LIGHTS];
  uniform vec3 toLights[DIRECTIONAL_LIGHTS];
#endif
#ifdef USE_MAP
  uniform sampler2D map;
#endif
#ifdef USE_ALPHAMAP
  uniform sampler2D alphaMap;
#endif
#ifdef USE_NORMALMAP
  uniform sampler2D normalMap;
  uniform vec2 normalScale;
#endif
#ifdef USE_SPECULARMAP
  uniform sampler2D specularMap;
#endif
#ifdef USE_EMISSIVEMAP
  uniform sampler2D emissiveMap;
#endif
void main() {
  vec4 diffuseColor = diffuse;
  #ifdef USE_MAP
    diffuseColor *= texture2D(map, vMapUv);
  #endif
  #ifdef USE_ALPHAMAP
    diffuseColor.a *= texture2D(alphaMap, vAlphaMapUv).g;
  #endif
  #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
    diffuseColor *= vColor;
  #endif

  // Never turned round for a back face: WPF lights both sides alike.
  #ifdef FLAT_SHADED
    vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  #else
    vec3 N = normalize(vNormalWorld);
  #endif
  #ifdef USE_NORMALMAP
    vec2 bump = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * normalScale;
    #ifdef USE_TANGENT
      vec3 T = vTangentWorld;
      vec3 B = vBitangentWorld;
    #else
      vec3 q0 = dFdx(vWorld);
      vec3 q1 = dFdy(vWorld);
      vec2 st0 = dFdx(vNormalMapUv);
      vec2 st1 = dFdy(vNormalMapUv);
      vec3 q1perp = cross(q1, N);
      vec3 q0perp = cross(N, q0);
      vec3 T = q1perp * st0.x + q0perp * st1.x;
      vec3 B = q1perp * st0.y + q0perp * st1.y;
      float longest = max(dot(T, T), dot(B, B));
      float toUnit = longest == 0.0 ? 0.0 : inversesqrt(longest);
      T *= toUnit;
      B *= toUnit;
    #endif
    N = normalize(N + bump.x * T + bump.y * B);
  #endif
  // After every derivative: they are undefined past a discard.
  #include <alphatest_fragment>

  vec3 shine = specular;
  #ifdef USE_SPECULARMAP
    shine *= texture2D(specularMap, vSpecularMapUv).rgb;
  #endif
  vec3 lit = vec3(0.0);
  #if DIRECTIONAL_LIGHTS > 0
    vec3 V = normalize(cameraPosition - vWorld);
    for (int i = 0; i < DIRECTIONAL_LIGHTS; i++) {
      float nl = dot(N, toLights[i]);
      float nh = dot(N, normalize(V + toLights[i]));
      float highlight = nl < 0.0 || nh <= 0.0 ? 0.0 : pow(nh, shininess);
      lit += directionalColors[i] * (max(nl, 0.0) * diffuseColor.rgb + min(highlight, diffuseColor.a) * shine);
    }
  #endif
  vec3 glow = emissive;
  #ifdef USE_EMISSIVEMAP
    glow *= texture2D(emissiveMap, vEmissiveMapUv).rgb;
  #endif
  vec3 flatLight = mix(ambient, diffuseColor.rgb, ownAmbient) * ambientColor;
  gl_FragColor = vec4(clamp(lit, 0.0, 1.0) + glow + flatLight, diffuseColor.a);
  #ifdef OPAQUE
    gl_FragColor.a = 1.0;
  #endif
  #include <premultiplied_alpha_fragment>
}`;

const UNLIT_VERTEX = /* glsl */ `
#include <common>
#include <color_pars_vertex>
#include <morphtarget_pars_vertex>
uniform float size;
uniform float scale;
#ifdef USE_POINTS_UV
  varying vec2 vUv;
  uniform mat3 uvTransform;
#endif
${DISPLAY}
void main() {
  #ifdef USE_POINTS_UV
    vUv = (uvTransform * vec3(uv, 1.0)).xy;
  #endif
  #include <morphinstance_vertex>
  ${VERTEX_COLOR}
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <project_vertex>
  gl_PointSize = size;
  #ifdef USE_SIZEATTENUATION
    if (isPerspectiveMatrix(projectionMatrix)) gl_PointSize *= scale / -mvPosition.z;
  #endif
}`;

const UNLIT_FRAGMENT = /* glsl */ `
#include <common>
#include <color_pars_fragment>
#include <map_particle_pars_fragment>
#include <alphatest_pars_fragment>
uniform vec4 diffuse;
void main() {
  vec4 diffuseColor = diffuse;
  #include <map_particle_fragment>
  #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
    diffuseColor *= vColor;
  #endif
  #include <alphatest_fragment>
  gl_FragColor = diffuseColor;
  #ifdef OPAQUE
    gl_FragColor.a = 1.0;
  #endif
  #include <premultiplied_alpha_fragment>
}`;

/** The rig's lights in display colours. Every material holds this one set, so a change reaches all of them. */
interface LightUniforms {
  readonly ambientColor: { value: Vector3 };
  readonly directionalColors: { value: Vector3[] };
  readonly toLights: { value: Vector3[] };
}

const MAPS = ["map", "alphaMap", "normalMap", "specularMap", "emissiveMap"] as const;

/** Stands in for a three.js material during a draw. three.js reads the maps and flags below to choose the shader's parts. */
class WpfMaterial extends ShaderMaterial {
  map: Texture | null = null;
  alphaMap: Texture | null = null;
  normalMap: Texture | null = null;
  specularMap: Texture | null = null;
  emissiveMap: Texture | null = null;
  readonly normalMapType = TangentSpaceNormalMap;
  flatShading = false;
  sizeAttenuation = false;
  /** Everything the compiled shader depends on, to compile again only when some of it changed. */
  shape = "";
  declare defines: { DIRECTIONAL_LIGHTS?: number };

  constructor(
    readonly lit: boolean,
    lights: LightUniforms,
  ) {
    super({
      vertexShader: lit ? LIT_VERTEX : UNLIT_VERTEX,
      fragmentShader: lit ? LIT_FRAGMENT : UNLIT_FRAGMENT,
      uniforms: {
        diffuse: { value: new Vector4() },
        alphaTest: { value: 0 },
        map: { value: null },
        alphaMap: { value: null },
        ...(lit
          ? {
              ...lights,
              ambient: { value: new Vector3() },
              ownAmbient: { value: 0 },
              specular: { value: new Vector3() },
              shininess: { value: 0 },
              emissive: { value: new Vector3() },
              normalScale: { value: null },
              normalMap: { value: null },
              specularMap: { value: null },
              emissiveMap: { value: null },
              mapTransform: { value: null },
              alphaMapTransform: { value: null },
              normalMapTransform: { value: null },
              specularMapTransform: { value: null },
              emissiveMapTransform: { value: null },
            }
          : { size: { value: 1 }, scale: { value: 1 }, uvTransform: { value: null } }),
      },
    });
  }

  put(uniform: string, value: unknown): void {
    const slot = this.uniforms[uniform];
    if (slot) slot.value = value;
  }

  vector(uniform: string): Vector4 {
    return this.uniforms[uniform]?.value as Vector4;
  }
}

/** Taken over from the three.js material as they are. */
const COPIED = [
  "side",
  "transparent",
  "blending",
  "blendSrc",
  "blendDst",
  "blendEquation",
  "blendSrcAlpha",
  "blendDstAlpha",
  "blendEquationAlpha",
  "blendColor",
  "blendAlpha",
  "premultipliedAlpha",
  "alphaToCoverage",
  "alphaTest",
  "vertexColors",
  "visible",
  "colorWrite",
  "depthTest",
  "depthFunc",
  "polygonOffset",
  "polygonOffsetFactor",
  "polygonOffsetUnits",
  "stencilWrite",
  "stencilWriteMask",
  "stencilFunc",
  "stencilRef",
  "stencilFuncMask",
  "stencilFail",
  "stencilZFail",
  "stencilZPass",
] as const satisfies readonly (keyof Material)[];

type AnyMaterial = Material & Partial<Omit<MeshPhongMaterial & MeshStandardMaterial & PointsMaterial, keyof Material>>;

interface Kinds {
  readonly isMeshStandardMaterial?: boolean;
  readonly isMeshPhongMaterial?: boolean;
  readonly isMeshLambertMaterial?: boolean;
  readonly isMeshToonMaterial?: boolean;
  readonly isMeshBasicMaterial?: boolean;
  readonly isLineBasicMaterial?: boolean;
  readonly isLineDashedMaterial?: boolean;
  readonly isPointsMaterial?: boolean;
}

/** Whether the mode lights a material or draws it flat; undefined leaves it to three.js. */
function litOf(material: Material): boolean | undefined {
  // A material whose shader the app patched keeps the app's shader.
  if (Object.hasOwn(material, "onBeforeCompile")) return undefined;
  const kind = material as Kinds;
  if (kind.isMeshStandardMaterial || kind.isMeshPhongMaterial || kind.isMeshLambertMaterial || kind.isMeshToonMaterial) return true;
  // Unlit, so it already shows its own colour, unless it was given a surface to be lit by.
  if (kind.isMeshBasicMaterial) return surfaces.has(material) ? true : undefined;
  if (kind.isPointsMaterial || (kind.isLineBasicMaterial && !kind.isLineDashedMaterial)) return false;
  return undefined;
}

const scratch = new Color();
const viewSize = new Vector2();

/** A colour's red, green and blue as the screen shows them. */
function shown(color: Color | undefined, scale = 1): [number, number, number] {
  if (!color) return [0, 0, 0];
  scratch.copy(color).multiplyScalar(scale).convertLinearToSRGB();
  return [scratch.r, scratch.g, scratch.b];
}

function setRgb(to: Vector3 | Vector4, [r = 0, g = 0, b = 0]: readonly number[]): void {
  to.x = r;
  to.y = g;
  to.z = b;
}

/**
 * The `"wpf"` mode of one WebGL context. During a draw each material it knows is swapped for a shader that has the same
 * settings, and swapped back after, so the app only ever sees its own materials and a change to one shows at the next draw.
 */
export class WpfLook {
  private readonly materials = new Map<Material, WpfMaterial>();
  private readonly textures = new Map<Texture, { readonly copy: Texture; version: number }>();
  private readonly usedMaterials = new Set<Material>();
  private readonly usedTextures = new Set<Texture>();
  private readonly lights: LightUniforms = {
    ambientColor: { value: new Vector3() },
    directionalColors: { value: [] },
    toLights: { value: [] },
  };
  private pixelRatio = 1;
  private height = 1;

  constructor(rig: LightRig) {
    this.setLights(rig);
  }

  setLights({ ambient, directional = [] }: LightRig): void {
    setRgb(this.lights.ambientColor.value, ambient === undefined ? [] : shown(new Color(ambient)));
    this.lights.directionalColors.value = directional.map(({ color, intensity = 1 }) =>
      new Vector3(...shown(new Color(color))).multiplyScalar(intensity),
    );
    this.lights.toLights.value = directional.map(({ direction: { x, y, z } }) => new Vector3(-x, -y, -z).normalize());
  }

  /** Runs `render` with every material under `roots` in this look, then frees what was made for materials no longer there. */
  draw(renderer: WebGLRenderer, roots: readonly Object3D[], render: () => void): void {
    this.pixelRatio = renderer.getPixelRatio();
    this.height = renderer.getSize(viewSize).y;
    this.usedMaterials.clear();
    this.usedTextures.clear();
    const own: [{ material?: Material | Material[] }, Material | Material[]][] = [];
    try {
      for (const root of roots) {
        root.traverse((node) => {
          const object = node as { material?: Material | Material[] };
          const { material } = object;
          if (!material) return;
          const stand = Array.isArray(material) ? material.map((one) => this.standIn(one)) : this.standIn(material);
          own.push([object, material]);
          object.material = stand;
        });
      }
      render();
    } finally {
      for (const [object, material] of own) object.material = material;
    }
    for (const material of this.materials.keys()) if (!this.usedMaterials.has(material)) this.dropMaterial(material);
    for (const texture of this.textures.keys()) if (!this.usedTextures.has(texture)) this.dropTexture(texture);
  }

  /** Frees everything the look made; the app's own materials and textures are untouched. */
  dispose(): void {
    for (const material of this.materials.keys()) this.dropMaterial(material);
    for (const texture of this.textures.keys()) this.dropTexture(texture);
  }

  private standIn(material: Material): Material {
    const lit = litOf(material);
    if (lit === undefined) return material;
    let stand = this.materials.get(material);
    if (!stand) {
      stand = new WpfMaterial(lit, this.lights);
      this.materials.set(material, stand);
      material.addEventListener("dispose", this.onMaterialDispose);
    }
    if (!this.usedMaterials.has(material)) {
      this.usedMaterials.add(material);
      this.update(stand, material);
    }
    return stand;
  }

  /** Brings a stand-in up to date with its material. Runs once a draw, so nobody has to say what changed. */
  private update(stand: WpfMaterial, material: AnyMaterial): void {
    const surface = surfaces.get(material);
    for (const key of COPIED) (stand as unknown as Record<string, unknown>)[key] = material[key];
    stand.depthWrite = surface ? (surface.depthWrite ?? true) : material.depthWrite;
    stand.wireframe = material.wireframe ?? false;
    stand.flatShading = material.flatShading ?? false;

    stand.map = this.raw(material.map);
    stand.alphaMap = this.raw(material.alphaMap);
    const diffuse = surface?.diffuse ?? [...shown(material.color), material.opacity];
    setRgb(stand.vector("diffuse"), diffuse);
    stand.vector("diffuse").w = diffuse[3] ?? 1;
    stand.put("alphaTest", material.alphaTest);
    if (stand.lit) this.updateLit(stand, material, surface);
    else this.updateUnlit(stand, material, surface);
    for (const name of MAPS) stand.put(name, stand[name]);

    const { side, transparent, blending, alphaToCoverage, alphaTest, vertexColors, premultipliedAlpha } = stand;
    const { flatShading, wireframe, sizeAttenuation } = stand;
    const lights = this.lights.toLights.value.length;
    const flags = [side, transparent, blending, alphaToCoverage, alphaTest > 0, vertexColors, premultipliedAlpha];
    const shape = [...flags, flatShading, wireframe, sizeAttenuation, lights, ...MAPS.map((name) => stand[name]?.channel ?? "")].join();
    if (shape === stand.shape) return;
    stand.shape = shape;
    stand.defines.DIRECTIONAL_LIGHTS = lights;
    stand.needsUpdate = true;
  }

  private updateLit(stand: WpfMaterial, material: AnyMaterial, surface: WpfSurface | undefined): void {
    // The formula has no use for an object-space normal map.
    stand.normalMap = material.normalMapType === TangentSpaceNormalMap ? this.raw(material.normalMap) : null;
    stand.emissiveMap = this.raw(material.emissiveMap);
    stand.specularMap = this.raw(surface?.specularMap === undefined ? material.specularMap : surface.specularMap);
    setRgb(stand.vector("ambient"), surface?.ambient ?? []);
    stand.put("ownAmbient", surface?.ambient ? 0 : 1);
    setRgb(stand.vector("specular"), surface?.specular ?? shown(material.specular));
    stand.put("shininess", surface?.shininess ?? material.shininess ?? 30);
    setRgb(stand.vector("emissive"), surface?.emissive ?? shown(material.emissive, material.emissiveIntensity));
    stand.put("normalScale", material.normalScale ?? null);
    for (const name of MAPS) this.putTransform(stand, `${name}Transform`, stand[name]);
  }

  private updateUnlit(stand: WpfMaterial, material: AnyMaterial, surface: WpfSurface | undefined): void {
    stand.sizeAttenuation = surface?.size === undefined && (material.sizeAttenuation ?? false);
    stand.put("size", (surface?.size ?? material.size ?? 1) * this.pixelRatio);
    stand.put("scale", this.height / 2);
    this.putTransform(stand, "uvTransform", stand.map ?? stand.alphaMap);
  }

  private putTransform(stand: WpfMaterial, uniform: string, texture: Texture | null): void {
    if (texture?.matrixAutoUpdate) texture.updateMatrix();
    stand.put(uniform, texture?.matrix ?? null);
  }

  /**
   * The texture with its values as they are in the file: one marked sRGB is turned linear by the GPU before the shader sees
   * it, so it is read through a copy without the mark. The copy shares the picture.
   */
  private raw(texture: Texture | null | undefined): Texture | null {
    if (!texture) return null;
    if (texture.colorSpace === NoColorSpace || texture.isRenderTargetTexture) return texture;
    this.usedTextures.add(texture);
    let entry = this.textures.get(texture);
    if (!entry) {
      entry = { copy: texture.clone(), version: texture.version };
      this.textures.set(texture, entry);
      texture.addEventListener("dispose", this.onTextureDispose);
      // Its picture hasn't arrived: the copy waits for it too.
      if (texture.version === 0) entry.copy.version = 0;
    } else if (entry.version !== texture.version) {
      entry.version = texture.version;
      entry.copy.copy(texture);
    }
    const { copy } = entry;
    copy.colorSpace = NoColorSpace;
    copy.channel = texture.channel;
    copy.matrixAutoUpdate = texture.matrixAutoUpdate;
    copy.offset.copy(texture.offset);
    copy.repeat.copy(texture.repeat);
    copy.center.copy(texture.center);
    copy.rotation = texture.rotation;
    if (!texture.matrixAutoUpdate) copy.matrix.copy(texture.matrix);
    return copy;
  }

  // An app that disposes a model expects its memory back at once, not at the next draw.
  private readonly onMaterialDispose = ({ target }: { readonly target: Material }): void => { this.dropMaterial(target); };
  private readonly onTextureDispose = ({ target }: { readonly target: Texture }): void => { this.dropTexture(target); };

  private dropMaterial(material: Material): void {
    material.removeEventListener("dispose", this.onMaterialDispose);
    this.materials.get(material)?.dispose();
    this.materials.delete(material);
  }

  private dropTexture(texture: Texture): void {
    texture.removeEventListener("dispose", this.onTextureDispose);
    this.textures.get(texture)?.copy.dispose();
    this.textures.delete(texture);
  }
}
