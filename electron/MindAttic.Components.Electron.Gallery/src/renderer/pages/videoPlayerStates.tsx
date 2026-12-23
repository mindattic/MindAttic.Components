import { Button } from "@mindattic/electron-react";
import { NO_TRIM, TrimBar, VideoPlayer, type TrimRange, type VideoPlayerHandle } from "@mindattic/electron-react/rich";
import { useRef, useState } from "react";
import type { ControlState } from "../gallery";

/** 12 seconds of test picture and tone at 30 frames a second (src/renderer/public/media). */
const SAMPLE = "media/sample.webm";

function PlayerWithTrim() {
  const player = useRef<VideoPlayerHandle>(null);
  const [range, setRange] = useState<TrimRange>(NO_TRIM);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  return (
    <>
      <VideoPlayer src={SAMPLE} handle={player} onPositionChange={setPosition} onDurationChange={setDuration}>
        <TrimBar
          duration={duration}
          value={range}
          onChange={setRange}
          position={position}
          onSeek={(seconds) => player.current?.seek(seconds)}
        />
      </VideoPlayer>
      <Button size="sm" onClick={() => player.current?.stepFrames(-1)}>
        Back a frame
      </Button>{" "}
      <Button size="sm" onClick={() => player.current?.stepFrames(1)}>
        On a frame
      </Button>
    </>
  );
}

export const videoPlayerStates: readonly ControlState[] = [
  {
    name: "default",
    note: "Click the picture or press Space; arrows seek and set the volume, M mutes, L loops, < and > change speed",
    render: () => <VideoPlayer src={SAMPLE} />,
    snippet: `<VideoPlayer src="app://viewer/media/captures/clip.mp4" />`,
  },
  {
    name: "with a TrimBar",
    note: "The handle seeks and steps by frame; I and O mark at the playhead while the bar has focus",
    render: () => <PlayerWithTrim />,
    snippet: `const player = useRef<VideoPlayerHandle>(null);
<VideoPlayer src={url} handle={player} onPositionChange={setPosition} onDurationChange={setDuration}>
  <TrimBar duration={duration} position={position} onSeek={(s) => player.current?.seek(s)} />
</VideoPlayer>
<Button onClick={() => player.current?.stepFrames(1)}>On a frame</Button>`,
  },
  {
    name: "can't be played",
    note: "A missing file or a format Chromium doesn't know",
    render: () => <VideoPlayer src="media/missing.webm" />,
    snippet: `<VideoPlayer src={url} onError={(error) => log(error.detail)} />`,
  },
  {
    name: "empty",
    note: "No src: nothing is open",
    render: () => <VideoPlayer />,
    snippet: `<VideoPlayer />`,
  },
];
