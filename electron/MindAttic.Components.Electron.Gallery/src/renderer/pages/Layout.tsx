import { Button, Sidebar, Splitter, StatusBar, StatusBarItem, TitleBar, toast } from "@mindattic/electron-react";
import type { MindatticWindowApi } from "@mindattic/electron-bridge";
import { ControlPage, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";

/** A window the sample TitleBar drives instead of the Gallery's own, so its buttons only say what they would do. */
const sampleWindow: MindatticWindowApi = {
  minimize: () => {
    toast("Minimize");
    return Promise.resolve();
  },
  toggleMaximize: () => {
    toast("Maximize");
    return Promise.resolve(false);
  },
  close: () => {
    toast("Close");
    return Promise.resolve();
  },
  isMaximized: () => Promise.resolve(false),
  onMaximizedChange: () => () => undefined,
};

const pane = (text: string) => <div className="gallery-pane">{text}</div>;

const titleBarStates: readonly ControlState[] = [
  {
    name: "default",
    note: "Frameless window controls; this one drives a sample window",
    render: () => <TitleBar title="Untitled - Editor" icon={""} windowApi={sampleWindow} />,
    snippet: `<TitleBar title="Untitled - Editor" icon="\uE8A5" />`,
  },
  {
    name: "with menu and actions",
    render: () => (
      <TitleBar
        title="Editor"
        windowApi={sampleWindow}
        menu={<Button variant="tool">File</Button>}
        actions={<Button variant="tool" icon={""} iconOnly label="Settings" />}
      />
    ),
    snippet: `<TitleBar title="Editor" menu={<MenuBar menus={menus} />} actions={<IconButton icon="\uE713" label="Settings" />} />`,
  },
  {
    name: "dialog window",
    render: () => <TitleBar title="Preferences" windowApi={sampleWindow} minimizable={false} maximizable={false} />,
    snippet: `<TitleBar title="Preferences" minimizable={false} maximizable={false} />`,
  },
];

const sidebarStates: readonly ControlState[] = [
  {
    name: "expanded, resizable",
    note: "Drag the edge, or focus it and use the arrow keys",
    render: () => (
      <div className="gallery-frame">
        <Sidebar
          label="Explorer"
          header="Explorer"
          footer="3 items"
          defaultWidth={180}
          minWidth={140}
          maxWidth={260}
          resizable
          showToggle
        >
          {pane("Sidebar content")}
        </Sidebar>
        {pane("Page")}
      </div>
    ),
    snippet: `<Sidebar label="Explorer" header="Explorer" defaultWidth={180} resizable showToggle persistKey="explorer">...</Sidebar>`,
  },
  {
    name: "collapsed",
    render: () => (
      <div className="gallery-frame">
        <Sidebar label="Explorer collapsed" defaultCollapsed showToggle>
          {pane("Sidebar content")}
        </Sidebar>
        {pane("Page")}
      </div>
    ),
    snippet: `<Sidebar label="Explorer" defaultCollapsed showToggle>...</Sidebar>`,
  },
  {
    name: "end side",
    render: () => (
      <div className="gallery-frame">
        {pane("Page")}
        <Sidebar label="Details" side="end" defaultWidth={160} showToggle>
          {pane("Details")}
        </Sidebar>
      </div>
    ),
    snippet: `<Sidebar label="Details" side="end">...</Sidebar>`,
  },
];

const statusBarStates: readonly ControlState[] = [
  {
    name: "items by tone",
    render: () => (
      <StatusBar
        start={
          <>
            <StatusBarItem icon={""} tone="good">
              Connected
            </StatusBarItem>
            <StatusBarItem tone="warn">2 warnings</StatusBarItem>
            <StatusBarItem tone="bad">1 error</StatusBarItem>
          </>
        }
        end={
          <>
            <StatusBarItem tone="muted">UTF-8</StatusBarItem>
            <StatusBarItem onClick={() => toast("Go to line")}>Ln 12, Col 4</StatusBarItem>
          </>
        }
      />
    ),
    snippet: `<StatusBar start={<StatusBarItem tone="good">Connected</StatusBarItem>} end={<StatusBarItem onClick={goTo}>Ln 12</StatusBarItem>} />`,
  },
];

const splitterStates: readonly ControlState[] = [
  {
    name: "horizontal",
    note: "Drag the handle, or focus it and use the arrow keys",
    render: () => (
      <div className="gallery-frame">
        <Splitter defaultSize={40} min={20} max={80} handleLabel="Resize panes">
          {pane("Left")}
          {pane("Right")}
        </Splitter>
      </div>
    ),
    snippet: `<Splitter defaultSize={40} min={20} max={80}>\n  <Left />\n  <Right />\n</Splitter>`,
  },
  {
    name: "vertical, collapsible",
    note: "Enter collapses and restores the first pane",
    render: () => (
      <div className="gallery-frame">
        <Splitter orientation="vertical" defaultSize={50} collapsible handleLabel="Resize output">
          {pane("Editor")}
          {pane("Output")}
        </Splitter>
      </div>
    ),
    snippet: `<Splitter orientation="vertical" collapsible persistKey="output">...</Splitter>`,
  },
];

const page: ControlPageProps = {
  title: "Layout",
  description:
    "The window frame's parts: the title bar, sidebars, the status bar and splitters. The Shell already lays the Gallery out with them.",
  sections: [
    { id: "title-bar", title: "TitleBar", content: <StateMatrix states={titleBarStates} minCellWidth="26rem" /> },
    { id: "sidebar", title: "Sidebar", content: <StateMatrix states={sidebarStates} minCellWidth="22rem" /> },
    { id: "status-bar", title: "StatusBar", content: <StateMatrix states={statusBarStates} minCellWidth="30rem" /> },
    { id: "splitter", title: "Splitter", content: <StateMatrix states={splitterStates} minCellWidth="22rem" /> },
  ],
};

export default function LayoutPage() {
  return <ControlPage {...page} />;
}
