import { Button, ListView, TreeView, treeFromPaths } from "@mindattic/electron-react";
import {
  DockLayout,
  MarkdownView,
  PropertyGrid,
  dockGroup,
  dockLayout,
  dockSplit,
  useDockLayout,
  type DockPane,
} from "@mindattic/electron-react/rich";
import { ControlPage, Snippet, type ControlPageProps } from "../gallery";

const files = treeFromPaths([
  "src.main.main.ts",
  "src.main.demoBackend.ts",
  "src.renderer.app.ts",
  "src.renderer.pages.Home.tsx",
  "contract.ts",
]);
const problems = ["Unused import in Home.tsx", "Missing alt text", "Long line in app.ts"].map((label, i) => ({
  key: String(i),
  label,
}));

const panes: readonly DockPane[] = [
  {
    id: "explorer",
    title: "Explorer",
    icon: "",
    content: <TreeView label="Files" nodes={files} defaultExpandedKeys={new Set(["src"])} />,
  },
  {
    id: "editor",
    title: "README.md",
    closable: false,
    content: (
      <MarkdownView
        source={
          "# Docking\n\nDrag a tab onto another group's edge, or focus a tab and press **Ctrl+Shift+M** to move it by keyboard."
        }
      />
    ),
  },
  {
    id: "problems",
    title: "Problems",
    content: <ListView label="Problems" items={problems} getKey={(row) => row.key} getLabel={(row) => row.label} />,
  },
  {
    id: "properties",
    title: "Properties",
    content: <PropertyGrid label="Editor" value={{ wordWrap: true, tabSize: 2, encoding: "UTF-8" }} />,
  },
];

const defaultLayout = dockLayout(
  dockSplit(
    "row",
    dockGroup(["explorer"], "left"),
    dockSplit("column", dockGroup(["editor"], "main"), dockGroup(["problems", "properties"], "bottom"), 70),
    25,
  ),
);

function DockDemo() {
  const dock = useDockLayout({ panes, defaultLayout, persistKey: "gallery.dock" });
  return (
    <div className="gallery-stack">
      <div className="gallery-row">
        <Button onClick={dock.reset}>Reset layout</Button>
        {dock.closed.map(({ pane }) => (
          <Button
            key={pane}
            size="sm"
            onClick={() => {
              dock.reopen(pane);
            }}
          >
            Reopen {panes.find((entry) => entry.id === pane)?.title ?? pane}
          </Button>
        ))}
      </div>
      <div className="gallery-dock">
        <DockLayout
          label="Workspace"
          panes={panes}
          defaultLayout={defaultLayout}
          layout={dock.layout}
          onLayoutChange={dock.setLayout}
        />
      </div>
    </div>
  );
}

const page: ControlPageProps = {
  title: "DockLayout",
  description:
    "Panes in tabbed groups and splits: drag or move them by keyboard, close and reopen them; the layout is saved and Reset restores the default.",
  sections: [
    {
      id: "dock",
      title: "Workspace",
      content: (
        <>
          <DockDemo />
          <Snippet
            code={`const dock = useDockLayout({ panes, defaultLayout, persistKey: "workspace" });
<DockLayout panes={panes} defaultLayout={defaultLayout} layout={dock.layout} onLayoutChange={dock.setLayout} />
<Button onClick={dock.reset}>Reset layout</Button>`}
          />
        </>
      ),
    },
  ],
};

export default function DockingPage() {
  return <ControlPage {...page} />;
}
