import { AddressBar, Button, confirm, EmbeddedBrowser, toast, Toggle } from "@mindattic/electron-react";
import { useState } from "react";
import { ControlPage, Snippet, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";

function LiveBrowser() {
  const [locked, setLocked] = useState(false);
  return (
    <>
      <div className="gallery-browser">
        <EmbeddedBrowser
          name="demo"
          label="Demo page"
          homeUrl="https://mindattic.com/"
          searchUrlTemplate="https://duckduckgo.com/?q={query}"
          lockedReason={locked ? "Navigation is locked while a run is going." : undefined}
        />
      </div>
      <Toggle checked={locked} onCheckedChange={setLocked}>
        Lock navigation
      </Toggle>
      <Button onClick={() => void confirm({ title: "Over the page", message: "The page makes way for this dialog." })}>
        Open a dialog over it
      </Button>
      <Snippet
        code={`// main: createApp({ browsers: { demo: { partition: "persist:gallery-browser", url: "https://mindattic.com/" } } })
<EmbeddedBrowser name="demo" homeUrl="https://mindattic.com/" lockedReason={running ? "Navigation is locked while a run is going." : undefined} />`}
      />
    </>
  );
}

const barStates: readonly ControlState[] = [
  {
    name: "default",
    render: () => <AddressBar url="https://mindattic.com/" canGoBack showHome onAction={(action, url) => toast(`${action} ${url ?? ""}`)} />,
    snippet: `<AddressBar url={url} canGoBack={canGoBack} showHome onAction={(action, url) => run(action, url)} />`,
  },
  {
    name: "loading",
    render: () => <AddressBar url="https://mindattic.com/" loading onAction={(action) => toast(action)} />,
    snippet: `<AddressBar url={url} loading onAction={run} />`,
  },
  {
    name: "locked",
    note: "Reload or enter an address to see why it is refused",
    render: () => (
      <AddressBar url="https://mindattic.com/" lockedReason="Navigation is locked while a run is going." onAction={(action) => toast(action)} />
    ),
    snippet: `<AddressBar url={url} lockedReason="Navigation is locked while a run is going." onAction={run} />`,
  },
];

const page: ControlPageProps = {
  title: "Browser",
  description:
    "EmbeddedBrowser shows a web page inside the app. Main owns the page, with its own logins and no access to the app, and keeps it running while you are on another page. Right-click the page for its menu; Ctrl+F there or on the control finds text in it.",
  sections: [
    { id: "embedded-browser", title: "EmbeddedBrowser", content: <LiveBrowser /> },
    { id: "address-bar", title: "AddressBar", content: <StateMatrix states={barStates} minCellWidth="30rem" /> },
  ],
};

export default function BrowserPage() {
  return <ControlPage {...page} />;
}
