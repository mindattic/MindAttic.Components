import {
  Badge,
  Button,
  ListView,
  Menu,
  MenuBar,
  Select,
  TabStrip,
  Tabs,
  TreeView,
  type ListOption,
  type MenuItem,
  type TabItem,
  type TreeNode,
} from "@mindattic/electron-react";
import { useRef, useState } from "react";
import { ControlPage, type ControlPageProps } from "../gallery";

interface Row {
  readonly key: string;
  readonly label: string;
  readonly automationId: string;
}

const tabItems: readonly TabItem[] = [
  { key: "general", id: "TabGeneral", label: "General" },
  { key: "advanced", id: "TabAdvanced", label: "Advanced" },
];

const stripItems: readonly TabItem[] = [
  { key: "one", id: "StripOne", label: "One" },
  { key: "two", id: "StripTwo", label: "Two" },
];

const rows: readonly Row[] = [
  { key: "alpha", label: "Alpha", automationId: "ListAlpha" },
  { key: "beta", label: "Beta", automationId: "ListBeta" },
];

const nodes: readonly TreeNode[] = [
  { key: "root", id: "TreeRoot", label: "Root", children: [{ key: "leaf", id: "TreeLeaf", label: "Leaf" }] },
];

const menuItems: readonly MenuItem[] = [
  { id: "open", elementId: "MenuOpen", label: "Open" },
  { id: "save", elementId: "MenuSave", label: "Save" },
];

const menuBarItems: readonly MenuItem[] = [
  { id: "file", elementId: "MenuBarFile", label: "File", submenu: menuItems },
];

const options: readonly ListOption[] = [
  { value: "red", id: "SelectRed", label: "Red" },
  { value: "green", id: "SelectGreen", label: "Green" },
];

/** Every id the page gives an item, with the control that renders it and the element it must land on. */
const expected: readonly { readonly id: string; readonly control: string; readonly role: string }[] = [
  { id: "TabGeneral", control: "Tabs", role: "tab" },
  { id: "TabAdvanced", control: "Tabs", role: "tab" },
  { id: "StripOne", control: "TabStrip", role: "tab" },
  { id: "StripTwo", control: "TabStrip", role: "tab" },
  { id: "ListAlpha", control: "ListView", role: "option" },
  { id: "ListBeta", control: "ListView", role: "option" },
  { id: "TreeRoot", control: "TreeView", role: "treeitem" },
  { id: "TreeLeaf", control: "TreeView", role: "treeitem" },
  { id: "MenuBarFile", control: "MenuBar", role: "menuitem" },
  { id: "MenuOpen", control: "Menu", role: "menuitem" },
  { id: "MenuSave", control: "Menu", role: "menuitem" },
  { id: "SelectRed", control: "Select", role: "option" },
  { id: "SelectGreen", control: "Select", role: "option" },
];

type Results = ReadonlyMap<string, boolean>;

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => { resolve(); }));
}

function StableIdsDemo() {
  const menuAnchor = useRef<HTMLButtonElement>(null);
  const selectTrigger = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [results, setResults] = useState<Results | undefined>(undefined);

  const check = async () => {
    setMenuOpen(true);
    selectTrigger.current?.click();
    await nextFrame();
    await nextFrame();
    setResults(new Map(expected.map(({ id, role }) => [id, document.getElementById(id)?.getAttribute("role") === role])));
    setMenuOpen(false);
    selectTrigger.current?.click();
  };

  const passed = results ? [...results.values()].every(Boolean) : undefined;
  return (
    <div className="gallery-stable-ids">
      <Tabs label="Settings" items={tabItems.map((item) => ({ ...item, content: <p>{item.label} panel</p> }))} />
      <TabStrip label="Pages" items={stripItems} />
      <div className="gallery-scroll-box gallery-scroll-box--short">
        <ListView label="Rows" items={rows} getKey={(row) => row.key} getLabel={(row) => row.label} getItemId={(row) => row.automationId} />
      </div>
      <div className="gallery-scroll-box gallery-scroll-box--short">
        <TreeView label="Tree" nodes={nodes} defaultExpandedKeys={new Set(["root"])} />
      </div>
      <MenuBar label="Main" items={menuBarItems} />
      <Button
        ref={menuAnchor}
        onClick={() => {
          setMenuOpen((was) => !was);
        }}
      >
        Menu
      </Button>
      <Menu
        items={menuItems}
        anchor={menuAnchor}
        open={menuOpen}
        onClose={() => {
          setMenuOpen(false);
        }}
        label="Commands"
      />
      <Select ref={selectTrigger} options={options} aria-label="Colour" />
      <Button onClick={() => void check()}>Check ids</Button>
      <p role="status" data-result={passed === undefined ? "pending" : passed ? "pass" : "fail"}>
        {passed === undefined ? "Not checked yet." : passed ? "Every id is on its element." : "Some ids are missing."}
      </p>
      {results && (
        <ul>
          {expected.map(({ id, control, role }) => (
            <li key={id}>
              <Badge kind={results.get(id) ? "good" : "bad"}>{results.get(id) ? "pass" : "fail"}</Badge> {control}: #{id}{" "}
              is role={role}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const page: ControlPageProps = {
  title: "Stable ids",
  description:
    "Tabs, TabStrip, ListView, TreeView, Menu, MenuBar and Select take an optional id per item and render it as the DOM id of the element that takes the click, so a ported WPF app keeps its AutomationIds for tours and e2e specs. Check ids opens the Menu and the Select and finds each one.",
  sections: [{ id: "ids", title: "Per-item ids", content: <StableIdsDemo /> }],
};

export default function StableIdsPage() {
  return <ControlPage {...page} />;
}
