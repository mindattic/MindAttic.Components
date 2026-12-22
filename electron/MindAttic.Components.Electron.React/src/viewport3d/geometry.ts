import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, type ColorRepresentation } from "three";

/** A mesh as flat arrays, each a typed array or the base64 of its little-endian bytes, as a host sends it over the Bridge. */
export interface MeshBuffers {
  /** x, y, z per vertex, float32. */
  readonly positions: Float32Array | string;
  /** Three per triangle, uint32, counter-clockwise from the front. Without it every three vertices are a triangle. */
  readonly indices?: Uint32Array | string;
  /** x, y, z per vertex, float32. Default: smooth normals worked out from the triangles. */
  readonly normals?: Float32Array | string;
  /** u, v per vertex, float32. */
  readonly uvs?: Float32Array | string;
}

export function base64Bytes(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

const floats = (data: Float32Array | string) => (typeof data === "string" ? new Float32Array(base64Bytes(data)) : data);

/**
 * A three.js geometry from flat arrays. For a left-handed model, mirror the object that shows it (`mesh.scale.x = -1`)
 * rather than the data: three.js then turns the faces the right way round, and picked points come back through
 * `worldToLocal` in the model's own frame.
 */
export function geometryFromBuffers({ positions, indices, normals, uvs }: MeshBuffers): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(floats(positions), 3));
  if (indices !== undefined) {
    const index = typeof indices === "string" ? new Uint32Array(base64Bytes(indices)) : indices;
    geometry.setIndex(new BufferAttribute(index, 1));
  }
  if (uvs !== undefined) geometry.setAttribute("uv", new BufferAttribute(floats(uvs), 2));
  if (normals !== undefined) geometry.setAttribute("normal", new BufferAttribute(floats(normals), 3));
  else geometry.computeVertexNormals();
  return geometry;
}

/** The vertex pairs of a mesh's edges; one two triangles share by index comes once. */
export function edgeIndices(triangles: ArrayLike<number>, vertexCount: number): Uint32Array {
  const seen = new Set<number>();
  const edges: number[] = [];
  const edge = (a: number, b: number) => {
    const key = Math.min(a, b) * vertexCount + Math.max(a, b);
    if (seen.has(key)) return;
    seen.add(key);
    edges.push(a, b);
  };
  for (let i = 0; i + 2 < triangles.length; i += 3) {
    const [a, b, c] = [triangles[i] ?? 0, triangles[i + 1] ?? 0, triangles[i + 2] ?? 0];
    edge(a, b);
    edge(b, c);
    edge(c, a);
  }
  return new Uint32Array(edges);
}

/**
 * The edges of a geometry's triangles as lines, to add beside or under its mesh. It shares the geometry's vertices, so
 * build it once per geometry and dispose the two together.
 */
export function wireframe(geometry: BufferGeometry, color: ColorRepresentation): LineSegments {
  const position = geometry.getAttribute("position");
  const triangles = geometry.index?.array ?? Uint32Array.from({ length: position.count }, (_, i) => i);
  const lines = new BufferGeometry();
  lines.setAttribute("position", position);
  lines.setIndex(new BufferAttribute(edgeIndices(triangles, position.count), 1));
  return new LineSegments(lines, new LineBasicMaterial({ color }));
}
