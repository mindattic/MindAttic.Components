import { Button, Checkbox } from "@mindattic/electron-react";
import {
  THREE,
  Viewport3D,
  arrowGeometry,
  axisDrag,
  axisTriad,
  boundsOf,
  disposeObject,
  fireConeGeometry,
  geometryFromBuffers,
  grid,
  lineUp,
  loadModel,
  planeDrag,
  renderToPng,
  wireframe,
  type InsetSpec,
  type Viewport3DHandle,
  type ViewportControls,
  type ViewportDrag,
  type ViewportPointer,
} from "@mindattic/electron-react/viewport3d";
import { useEffect, useMemo, useRef, useState } from "react";
import { ControlPage, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";

/** A stand-in ship's flat arrays, base64 as a host would send them. */
function shipBuffers(): { positions: string; indices: string } {
  const positions: number[] = [];
  const indices: number[] = [];
  const rings = [
    [-4, 0.5],
    [-3.2, 1],
    [1, 1.1],
    [3, 0.6],
    [4.5, 0.1],
  ] as const;
  const sides = 10;
  for (const [z, radius] of rings) {
    for (let i = 0; i < sides; i++) {
      const angle = (2 * Math.PI * i) / sides;
      positions.push(Math.cos(angle) * radius * 1.5, Math.sin(angle) * radius * 0.7, z);
    }
  }
  for (let ring = 0; ring + 1 < rings.length; ring++) {
    for (let i = 0; i < sides; i++) {
      const a = ring * sides + i;
      const b = ring * sides + ((i + 1) % sides);
      indices.push(a, b, b + sides, a, b + sides, a + sides);
    }
  }
  const encode = (data: Float32Array | Uint32Array) => btoa(String.fromCharCode(...new Uint8Array(data.buffer)));
  return { positions: encode(new Float32Array(positions)), indices: encode(new Uint32Array(indices)) };
}

function ship(color: string): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({ color, flatShading: true, side: THREE.DoubleSide, roughness: 0.6 });
  return new THREE.Mesh(geometryFromBuffers(shipBuffers()), material);
}

const AXES = [
  { name: "x", direction: new THREE.Vector3(1, 0, 0), color: "#ff4d4d" },
  { name: "y", direction: new THREE.Vector3(0, 1, 0), color: "#5ce05c" },
  { name: "z", direction: new THREE.Vector3(0, 0, 1), color: "#4d8aff" },
] as const;

/** A handle inside the hull: drag the ball across the view or an arrow along its axis, Escape puts it back. */
function Editor() {
  const view = useRef<Viewport3DHandle>(null);
  const [xray, setXray] = useState(false);
  const [edges, setEdges] = useState(false);
  const [at, setAt] = useState<readonly [number, number, number]>([0, 0, -3]);

  const scene = useMemo(() => {
    const hull = ship("#9aa6b8");
    const handle = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 10), new THREE.MeshStandardMaterial({ color: "#ffb066" }));
    const cone = new THREE.Mesh(
      fireConeGeometry({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, 25, 2),
      new THREE.MeshBasicMaterial({ color: "#ff8a2a", transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }),
    );
    cone.raycast = () => undefined;
    const arrows = AXES.map(({ name, direction, color }) => {
      const arrow = new THREE.Mesh(arrowGeometry({ x: 0, y: 0, z: 0 }, direction, 1.2, 0.04), new THREE.MeshBasicMaterial({ color }));
      arrow.name = name;
      return arrow;
    });
    handle.add(ball, cone, ...arrows);
    const lines = wireframe(hull.geometry, "#59d9ff");
    const floor = grid({ center: { x: 0, y: -1, z: 0 }, extent: 14, minor: 0.5 });
    return { hull, handle, ball, lines, floor };
  }, []);
  const inset = useMemo<InsetSpec>(() => ({ objects: axisTriad(), size: 90 }), []);
  const objects = useMemo(() => [scene.hull, scene.floor, ...(edges ? [scene.lines] : [])], [scene, edges]);
  const overlay = useMemo(() => [scene.handle], [scene]);

  useEffect(() => {
    view.current?.frame();
  }, [scene]);
  useEffect(() => {
    const material = scene.hull.material as THREE.MeshStandardMaterial;
    material.transparent = xray;
    material.opacity = xray ? 0.3 : 1;
    material.depthWrite = !xray;
    material.needsUpdate = true;
    view.current?.requestRender();
  }, [scene, xray]);
  useEffect(() => {
    scene.handle.position.set(...at);
    view.current?.requestRender();
  }, [scene, at]);

  const press = (pointer: ViewportPointer): ViewportDrag | undefined => {
    const hit = pointer.pick({ objects: overlay, rank: ({ object }) => (object === scene.ball ? 1 : 0) })[0];
    if (!hit) return undefined;
    const from = scene.handle.position.clone();
    const axis = AXES.find(({ name }) => name === hit.object.name);
    const path = axis ? axisDrag(pointer.ray, from, axis.direction) : planeDrag(pointer.ray, from, pointer.look);
    const put = (point: THREE.Vector3 | undefined) => {
      if (point) setAt([point.x, point.y, point.z]);
    };
    return { onMove: ({ ray }) => { put(path(ray)); }, onCancel: () => { put(from); } };
  };

  return (
    <div className="gallery-viewport">
      <div className="gallery-viewport__bar">
        <Button size="sm" onClick={() => view.current?.frame(undefined, { ms: 250 })}>Frame</Button>
        <Checkbox checked={xray} onCheckedChange={setXray}>X-ray</Checkbox>
        <Checkbox checked={edges} onCheckedChange={setEdges}>Edges</Checkbox>
        <output>{at.map((value) => value.toFixed(2)).join(", ")}</output>
      </div>
      <Viewport3D
        id="ViewportEditor"
        className="gallery-viewport__view"
        handle={view}
        label="Ship editor"
        objects={objects}
        overlay={overlay}
        inset={inset}
        onPress={press}
      />
    </div>
  );
}

/** Models from buffers and files, side by side: tap one to select it, double-tap to frame it. */
function Lineup() {
  const view = useRef<Viewport3DHandle>(null);
  const [models, setModels] = useState<readonly THREE.Object3D[]>([]);
  const [selected, setSelected] = useState<THREE.Object3D>();
  const [controls, setControls] = useState<ViewportControls>("orbit");
  const [spin, setSpin] = useState(false);
  const [wpf, setWpf] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const stop = new AbortController();
    let loaded: THREE.Object3D[] = [];
    const load = async () => {
      const files = await Promise.all(["models/pyramid.gltf", "models/crate.obj"].map((url) => loadModel(url, { signal: stop.signal })));
      loaded = [new THREE.Group().add(ship("#7cc4a0")), ...files.map(({ object }) => object)];
      stop.signal.throwIfAborted();
      ["ship (buffers)", "pyramid.gltf", "crate.obj"].forEach((name, i) => {
        const model = loaded[i];
        if (model) model.name = name;
      });
      lineUp(loaded);
      setModels(loaded);
    };
    load().catch((e: unknown) => {
      if (!stop.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    });
    return () => {
      stop.abort();
      loaded.forEach(disposeObject);
    };
  }, []);
  useEffect(() => {
    if (models.length > 0) view.current?.frame(models, { direction: { x: 0, y: 0.42, z: 1 } });
  }, [models]);

  const box = useMemo(
    () => (selected ? [new THREE.Box3Helper(boundsOf([selected]), new THREE.Color("#59d9ff"))] : []),
    [selected],
  );
  const labels = useMemo(
    () =>
      models.map((model) => {
        const { min, max } = boundsOf([model]);
        return { id: model.name, position: { x: (min.x + max.x) / 2, y: 0, z: max.z }, content: model.name };
      }),
    [models],
  );
  const owner = (pointer: ViewportPointer) => {
    let hit = pointer.pick({ objects: models })[0]?.object;
    while (hit && !models.includes(hit)) hit = hit.parent ?? undefined;
    return hit;
  };
  return (
    <div className="gallery-viewport">
      <div className="gallery-viewport__bar">
        <Checkbox checked={controls === "fly"} onCheckedChange={(on) => { setControls(on ? "fly" : "orbit"); }}>Fly</Checkbox>
        <Checkbox checked={spin} onCheckedChange={setSpin}>Spin</Checkbox>
        <Checkbox checked={wpf} onCheckedChange={setWpf}>WPF look</Checkbox>
        <output>{error ?? selected?.name ?? "Nothing selected"}</output>
      </div>
      <Viewport3D
        id="ViewportLineup"
        className="gallery-viewport__view"
        handle={view}
        label="Model lineup"
        objects={models}
        overlay={box}
        labels={labels}
        controls={controls}
        materialMode={wpf ? "wpf" : "standard"}
        flyFloor={0.05}
        zoomToPointer
        onTap={(pointer) => { setSelected(owner(pointer)); }}
        onDoubleTap={(pointer) => { view.current?.frame(owner(pointer) ?? models, { ms: 300 }); }}
        onFrame={spin ? (seconds) => { for (const model of models) model.rotation.y += seconds * 0.5; } : undefined}
      />
    </div>
  );
}

function Thumbnails() {
  const [urls, setUrls] = useState<readonly string[]>([]);
  useEffect(() => {
    let gone = false;
    let made: string[] = [];
    const draw = async () => {
      const blobs = await Promise.all(
        ["#9aa6b8", "#7cc4a0", "#ffb066"].map(async (color) => {
          const model = ship(color);
          const blob = await renderToPng([model], { width: 160, height: 160, background: "#0b1018" });
          disposeObject(model);
          return blob;
        }),
      );
      if (gone) return;
      made = blobs.map((blob) => URL.createObjectURL(blob));
      setUrls(made);
    };
    void draw();
    return () => {
      gone = true;
      made.forEach((url) => { URL.revokeObjectURL(url); });
    };
  }, []);
  return (
    <div className="gallery-viewport__bar">
      {urls.map((url, i) => (
        <img key={url} src={url} width={160} height={160} alt={`Ship ${String(i + 1)}`} />
      ))}
    </div>
  );
}

const editorStates: readonly ControlState[] = [
  {
    name: "handles in a hull",
    note: "Drag the ball or an arrow; Escape puts it back. Anywhere else orbits, right-drag pans, the wheel zooms",
    render: () => <Editor />,
    snippet: `const press = (pointer) => {
  const [hit] = pointer.pick({ objects: handles });
  if (!hit) return undefined; // the camera's
  const path = planeDrag(pointer.ray, handle.position, pointer.look);
  return { onMove: ({ ray }) => moveTo(path(ray)), onCancel: putBack };
};
<Viewport3D label="Ship editor" objects={[hull, floor]} overlay={[handle]}
  inset={{ objects: axisTriad() }} onPress={press} />`,
  },
  {
    name: "side by side",
    note: "Buffers, a glTF and an OBJ. Click selects, double-click frames; Fly takes W A S D, Q and E, and right-drag; WPF look lights them as WPF's 3D views do",
    render: () => <Lineup />,
    snippet: `const { object } = await loadModel("app://viewer/media/models/crate.obj");
lineUp([ship, object]);
<Viewport3D label="Model lineup" objects={[ship, object]} controls="fly" labels={labels} />`,
  },
];

const thumbnailStates: readonly ControlState[] = [
  {
    name: "rendered to PNG",
    render: () => <Thumbnails />,
    snippet: `const png = await renderToPng([model], { width: 160, height: 160, background: "#0b1018" });`,
  },
];

const page: ControlPageProps = {
  title: "3D",
  description:
    "Viewport3D shows an app's three.js objects: models from buffers or files, an overlay drawn over everything, an inset that turns with the camera, orbit and fly cameras, and presses the app can take over to drag things.",
  sections: [
    { id: "viewport-live", title: "Viewport3D", content: <StateMatrix states={editorStates} minCellWidth="30rem" /> },
    { id: "viewport-png", title: "Off screen", content: <StateMatrix states={thumbnailStates} minCellWidth="30rem" /> },
  ],
};

export default function Viewport3DPage() {
  return <ControlPage {...page} />;
}
