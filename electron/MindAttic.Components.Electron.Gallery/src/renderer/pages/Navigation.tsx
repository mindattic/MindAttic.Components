import {
  Button,
  ContextMenu,
  ListView,
  Menu,
  TabStrip,
  Tabs,
  Toolbar,
  toast,
  TreeView,
  treeFromPaths,
  type MenuItem,
  type TabItem,
  type ToolbarItem,
} from "@mindattic/electron-react";
import { useRef, useState } from "react";
import { ControlPage, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";

const ITEM_COUNT = 10_000;

interface Row {
  readonly key: string;
  readonly label: string;
}

const rows: readonly Row[] = Array.from({ length: ITEM_COUNT }, (_, i) => ({
  key: `row-${String(i)}`,
  label: `Item ${String(i + 1)}`,
}));

/** 10 groups of 10 folders of 100 leaves. */
const treePaths = Array.from({ length: ITEM_COUNT }, (_, i) => {
  const group = Math.floor(i / 1000) + 1;
  const folder = Math.floor((i % 1000) / 100) + 1;
  return `Group ${String(group)}.Folder ${String(folder)}.Item ${String((i % 100) + 1)}`;
});
const tree = treeFromPaths(treePaths);

const tabItems: readonly TabItem[] = [
  { key: "build", label: "Build", status: "good" },
  { key: "tests", label: "Tests", status: "warning", badge: "3", closable: true },
  { key: "deploy", label: "Deploy", status: "bad", closable: true },
  { key: "logs", label: "Logs", locked: true },
  { key: "archive", label: "Archive", disabled: true },
];

const menuItems: readonly MenuItem[] = [
  { id: "new", label: "New", accelerator: "CmdOrCtrl+N" },
  { id: "open", label: "Open...", accelerator: "CmdOrCtrl+O" },
  {
    type: "submenu",
    label: "Recent",
    submenu: [
      { id: "recent-1", label: "report.md" },
      { id: "recent-2", label: "notes.txt" },
    ],
  },
  { type: "separator" },
  { id: "wrap", type: "checkbox", label: "Word wrap", checked: true },
  { id: "save", label: "Save", enabled: false },
];

const contextItems: readonly MenuItem[] = [
  { id: "cut", label: "Cut", accelerator: "CmdOrCtrl+X" },
  { id: "copy", label: "Copy", accelerator: "CmdOrCtrl+C" },
  { id: "paste", label: "Paste", accelerator: "CmdOrCtrl+V", enabled: false },
];

const toolbarItems: readonly ToolbarItem[] = [
  { id: "bold", type: "toggle", label: "Bold", icon: "", iconOnly: true },
  { id: "italic", type: "toggle", label: "Italic", icon: "", iconOnly: true, pressed: true },
  { id: "sep", type: "separator" },
  { id: "undo", label: "Undo", icon: "" },
  { id: "redo", label: "Redo", icon: "", disabled: true },
];

const ran = (item: MenuItem) => {
  toast({ message: `Ran ${item.label ?? item.id ?? "item"}` });
};

function MenuDemo() {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        ref={anchor}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((was) => !was);
        }}
      >
        File
      </Button>
      <Menu
        items={menuItems}
        anchor={anchor}
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        onCommand={ran}
        label="File"
      />
    </>
  );
}

const tabStates: readonly ControlState[] = [
  {
    name: "Tabs",
    note: "Arrow keys move, Home and End jump",
    render: () => (
      <Tabs
        label="Pipeline"
        items={tabItems.map((item) => ({ ...item, content: <p>{item.label} panel</p> }))}
        defaultSelectedKey="build"
      />
    ),
    snippet: `<Tabs label="Pipeline" items={[{ key: "build", label: "Build", content: <BuildPanel /> }]} />`,
  },
  {
    name: "TabStrip, reorder and close",
    note: "Drag, or Ctrl+Shift+Arrow, reorders; Delete closes",
    render: () => (
      <TabStrip
        label="Open files"
        items={tabItems}
        defaultSelectedKey="tests"
        allowReorder
        onClose={(key) => toast(`Close ${key}`)}
      />
    ),
    snippet: `<TabStrip items={tabs} allowReorder onReorder={setOrder} onClose={close} />`,
  },
  {
    name: "TabStrip, left",
    render: () => (
      <TabStrip label="Sections" items={tabItems.slice(0, 3)} defaultSelectedKey="build" placement="left" />
    ),
    snippet: `<TabStrip items={tabs} placement="left" />`,
  },
];

const listStates: readonly ControlState[] = [
  {
    name: `ListView, ${ITEM_COUNT.toLocaleString()} rows`,
    note: "Virtualized; Shift and Ctrl multi-select, type to jump",
    render: () => (
      <div className="gallery-scroll-box">
        <ListView
          label="Items"
          items={rows}
          getKey={(row) => row.key}
          getLabel={(row) => row.label}
          selectionMode="multiple"
        />
      </div>
    ),
    snippet: `<ListView items={rows} getKey={(r) => r.key} getLabel={(r) => r.label} selectionMode="multiple" />`,
  },
  {
    name: `ListView as a grid, ${ITEM_COUNT.toLocaleString()} cells`,
    note: "Cells wrap to the width; Left and Right move by cell, Up and Down by row",
    render: () => (
      <div className="gallery-scroll-box">
        <ListView
          label="Cards"
          items={rows}
          getKey={(row) => row.key}
          getLabel={(row) => row.label}
          itemWidth={120}
          itemHeight={80}
          selectionMode="multiple"
        />
      </div>
    ),
    snippet: `<ListView items={devices} itemWidth={150} itemHeight={180} renderItem={(d) => <DeviceCard device={d} />} ... />`,
  },
  {
    name: `TreeView, ${ITEM_COUNT.toLocaleString()} leaves`,
    note: "Right and Left expand and collapse; checkboxes cascade",
    render: () => (
      <div className="gallery-scroll-box">
        <TreeView label="Folders" nodes={tree} defaultExpandedKeys={new Set([tree[0]?.key ?? ""])} checkboxes />
      </div>
    ),
    snippet: `<TreeView nodes={treeFromPaths(paths)} checkboxes />`,
  },
  {
    name: "empty",
    render: () => (
      <div className="gallery-scroll-box gallery-scroll-box--short">
        <ListView
          label="Nothing"
          items={[] as Row[]}
          getKey={(row) => row.key}
          getLabel={(row) => row.label}
          emptyText="No items yet"
        />
      </div>
    ),
    snippet: `<ListView items={[]} emptyText="No items yet" ... />`,
  },
];

const menuStates: readonly ControlState[] = [
  {
    name: "Menu",
    note: "Enter or Down opens; submenus, checkbox and disabled items",
    render: () => <MenuDemo />,
    snippet: `<Menu items={items} anchor={buttonRef} open={open} onClose={close} onCommand={run} />`,
  },
  {
    name: "ContextMenu",
    note: "Right-click, Shift+F10 or the Menu key",
    render: () => (
      <ContextMenu items={contextItems} onCommand={ran} label="Edit" className="gallery-context-target" tabIndex={0}>
        Right-click here
      </ContextMenu>
    ),
    snippet: `<ContextMenu items={items} onCommand={run}>Right-click here</ContextMenu>`,
  },
  {
    name: "Toolbar",
    note: "Arrow keys move between buttons",
    render: () => <Toolbar label="Format" items={toolbarItems} />,
    snippet: `<Toolbar label="Format" items={[{ id: "bold", type: "toggle", icon: "\\uE8DD", iconOnly: true, label: "Bold" }]} />`,
  },
  {
    name: "Toolbar, vertical",
    render: () => <Toolbar label="Tools" items={toolbarItems} orientation="vertical" />,
    snippet: `<Toolbar items={items} orientation="vertical" />`,
  },
];

const page: ControlPageProps = {
  title: "Navigation",
  description:
    "Tabs, lists, trees, menus and toolbars, every one usable by keyboard. The list and the tree hold 10,000 items each.",
  sections: [
    { id: "tabs", title: "Tabs and TabStrip", content: <StateMatrix states={tabStates} minCellWidth="24rem" /> },
    { id: "lists", title: "ListView and TreeView", content: <StateMatrix states={listStates} minCellWidth="20rem" /> },
    { id: "menus", title: "Menu, ContextMenu and Toolbar", content: <StateMatrix states={menuStates} /> },
  ],
};

export default function NavigationPage() {
  return <ControlPage {...page} />;
}
