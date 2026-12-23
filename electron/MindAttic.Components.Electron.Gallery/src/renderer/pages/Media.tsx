import { Button } from "@mindattic/electron-react";
import { NO_TRIM, TrimBar, markTrim, type TrimHandle, type TrimRange } from "@mindattic/electron-react/rich";
import { useState } from "react";
import { ControlPage, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";
import { videoPlayerStates } from "./videoPlayerStates";

const DURATION = 95.5;

function ControlledTrim() {
  const [range, setRange] = useState<TrimRange>({ in: 12, out: 48.25 });
  const [position, setPosition] = useState(30);
  const mark = (handle: TrimHandle) => {
    setRange(markTrim(range, handle, position, DURATION));
  };
  return (
    <>
      <TrimBar duration={DURATION} value={range} onChange={setRange} position={position} onSeek={setPosition} />
      <Button size="sm" onClick={() => { mark("in"); }}>
        Set start
      </Button>{" "}
      <Button size="sm" onClick={() => { mark("out"); }}>
        Set end
      </Button>{" "}
      <Button size="sm" onClick={() => { setRange(NO_TRIM); }}>
        Clear
      </Button>
    </>
  );
}

const trimStates: readonly ControlState[] = [
  {
    name: "controlled, with a playhead",
    note: "Drag a handle or the timeline; arrows move the focused one, I and O mark at the playhead, Delete clears",
    render: () => <ControlledTrim />,
    snippet: `const [range, setRange] = useState<TrimRange>(NO_TRIM);
<TrimBar duration={duration} value={range} onChange={setRange} position={position} onSeek={seek} />
<Button onClick={() => setRange(markTrim(range, "in", position, duration))}>Set start</Button>`,
  },
  {
    name: "no marks",
    note: "The whole file is kept",
    render: () => <TrimBar duration={DURATION} />,
    snippet: `<TrimBar duration={95.5} />`,
  },
  {
    name: "minimum length",
    note: "The handles stop 10 seconds apart",
    render: () => <TrimBar duration={DURATION} defaultValue={{ in: 20, out: 40 }} minLength={10} />,
    snippet: `<TrimBar duration={95.5} defaultValue={{ in: 20, out: 40 }} minLength={10} />`,
  },
  {
    name: "disabled",
    note: "While a cut runs, or without ffmpeg",
    render: () => <TrimBar duration={DURATION} defaultValue={{ in: 20, out: 40 }} disabled />,
    snippet: `<TrimBar duration={95.5} value={range} disabled />`,
  },
  {
    name: "length unknown",
    note: "Before the file's metadata loads",
    render: () => <TrimBar duration={NaN} />,
    snippet: `<TrimBar duration={video.duration} />`,
  },
];

const page: ControlPageProps = {
  title: "Media",
  description: "Controls for video and songs. VideoPlayer plays a URL with a transport under the picture. TrimBar marks the range to keep over a timeline and works with any player that has a position and a duration.",
  sections: [
    { id: "video-player", title: "VideoPlayer", content: <StateMatrix states={videoPlayerStates} minCellWidth="30rem" /> },
    { id: "trim-bar", title: "TrimBar", content: <StateMatrix states={trimStates} minCellWidth="26rem" /> },
  ],
};

export default function MediaPage() {
  return <ControlPage {...page} />;
}
