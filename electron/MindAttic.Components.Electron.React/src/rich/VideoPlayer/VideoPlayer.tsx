import {
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from "react";
import { Button } from "../../controls/Button/Button.js";
import { IconButton } from "../../controls/Button/IconButton.js";
import { Range } from "../../controls/Range/Range.js";
import { Select } from "../../controls/Select/Select.js";
import { Spinner } from "../../controls/Spinner/Spinner.js";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { useControllableState } from "../../useControllableState.js";
import { IDLE, formatClock, frameTime, nextRate, readPlayback, type PlaybackError, type PlaybackState } from "./playback.js";

/** Segoe Fluent Icons. */
const ICONS = { play: "\uE768", pause: "\uE769", volume: "\uE767", mute: "\uE74F", loop: "\uE8EE" };

const RATES: readonly number[] = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

/** How often the position is reported while playing. */
const TICK_MS = 100;

export interface VideoPlayerHandle {
  /** The media element, for what the handle doesn't cover (e.g. drawing the frame to a canvas). */
  readonly element: HTMLVideoElement | null;
  /** The position now, in seconds: newer than the last onPositionChange. */
  readonly position: number;
  /** The length in seconds, 0 until it is known. */
  readonly duration: number;
  /** Plays from the position, or from the start after the end. */
  readonly play: () => void;
  readonly pause: () => void;
  readonly togglePlay: () => void;
  /** Goes to a time in seconds. Before the file has opened, it opens there. */
  readonly seek: (seconds: number) => void;
  readonly seekBy: (seconds: number) => void;
  /** Pauses and moves this many frames, back when negative, at the player's `frameRate`. */
  readonly stepFrames: (frames: number) => void;
  /** Stops and lets the file go, so it can be deleted or overwritten. reload() or a new src opens again. */
  readonly release: () => void;
  /** Opens src again from the start, e.g. after the file changed. */
  readonly reload: () => void;
}

/** DOM ids of the transport's parts, e.g. ported WPF AutomationIds. */
export interface VideoPlayerIds {
  readonly playPause?: string;
  readonly seek?: string;
  readonly time?: string;
  readonly mute?: string;
  readonly volume?: string;
  readonly loop?: string;
  readonly rate?: string;
}

type DivProps = Omit<ComponentPropsWithRef<"div">, "onEnded" | "onError" | "onVolumeChange" | "onRateChange" | "onDurationChange">;

export interface VideoPlayerProps extends DivProps {
  /** A URL, never a file path: app://<name>/media/<root>/<path> for a local file. Leave it out for an empty player. */
  readonly src?: string;
  /** Plays each src as soon as it opens. Default false. */
  readonly autoPlay?: boolean;
  /** A picture shown until the first frame, or for a song, its cover. */
  readonly poster?: string;
  /** 0 to 100. Default 80. Kept from one src to the next, as are mute, rate and loop. */
  readonly volume?: number;
  readonly defaultVolume?: number;
  readonly onVolumeChange?: (volume: number) => void;
  readonly muted?: boolean;
  readonly defaultMuted?: boolean;
  readonly onMutedChange?: (muted: boolean) => void;
  /** 1 is normal speed. */
  readonly rate?: number;
  readonly defaultRate?: number;
  readonly onRateChange?: (rate: number) => void;
  /** The speeds offered, slowest first. Default 0.25 to 2. */
  readonly rates?: readonly number[];
  /** Repeat at the end; onEnded is then not called. */
  readonly loop?: boolean;
  readonly defaultLoop?: boolean;
  readonly onLoopChange?: (loop: boolean) => void;
  readonly onPlayingChange?: (playing: boolean) => void;
  /** Seconds, about ten times a second while playing, and on every seek. */
  readonly onPositionChange?: (seconds: number) => void;
  /** Seconds, once the file has opened; 0 when it is let go. */
  readonly onDurationChange?: (seconds: number) => void;
  readonly onEnded?: () => void;
  /** The URL can't be played. The player shows the message itself. */
  readonly onError?: (error: PlaybackError) => void;
  /**
   * Keys handled while focus is in the player. "all" (default): Space play or pause, Left and Right seek, Home and End,
   * Up and Down volume, M mute, L loop, < and > speed, comma and period one frame. "playback" leaves the arrows, Home
   * and End to the app, e.g. a viewer that steps through files with them. "none" handles none.
   */
  readonly keys?: "all" | "playback" | "none";
  /** Seconds per Left or Right press. Default 5. */
  readonly seekStep?: number;
  /** Seconds per Shift+Left or Shift+Right press. Default 30. */
  readonly largeSeekStep?: number;
  /** Frames a second, for stepping by frame; Chromium doesn't say what a file has. Default 30. */
  readonly frameRate?: number;
  /** Show the transport under the picture. Default true. */
  readonly transport?: boolean;
  /** Default m:ss, h:mm:ss from an hour up. */
  readonly formatTime?: (seconds: number) => string;
  readonly ids?: VideoPlayerIds;
  readonly handle?: Ref<VideoPlayerHandle>;
  /** Shown under the transport, e.g. a TrimBar; keys it handles stay its own. */
  readonly children?: ReactNode;
}

function same(a: PlaybackState, b: PlaybackState): boolean {
  return (
    a.playing === b.playing &&
    a.ended === b.ended &&
    a.buffering === b.buffering &&
    a.position === b.position &&
    a.duration === b.duration &&
    a.error?.reason === b.error?.reason &&
    a.error?.detail === b.error?.detail
  );
}

/**
 * Plays a video or song from a URL (WPF Media.Viewer's video stage and transport): click the picture or press Space to
 * play and pause; the transport has the seek bar, time, mute, volume, speed and loop. It shows a spinner while it waits
 * for data and a message with Try again when a file can't be played. An app drives it through `handle`.
 */
export function VideoPlayer({
  src,
  autoPlay = false,
  poster,
  volume: givenVolume,
  defaultVolume = 80,
  onVolumeChange,
  muted: givenMuted,
  defaultMuted = false,
  onMutedChange,
  rate: givenRate,
  defaultRate = 1,
  onRateChange,
  rates = RATES,
  loop: givenLoop,
  defaultLoop = false,
  onLoopChange,
  onPlayingChange,
  onPositionChange,
  onDurationChange,
  onEnded,
  onError,
  keys = "all",
  seekStep = 5,
  largeSeekStep = 30,
  frameRate = 30,
  transport = true,
  formatTime = formatClock,
  ids,
  handle,
  children,
  className,
  onKeyDown,
  ref,
  ...rest
}: VideoPlayerProps) {
  const root = useRef<HTMLDivElement | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  /** Where to open the file, from a seek made before its length was known. */
  const pendingSeek = useRef<number | undefined>(undefined);
  const last = useRef<PlaybackState>(IDLE);
  const [state, setState] = useState<PlaybackState>(IDLE);
  const [volume, setVolume] = useControllableState(givenVolume, defaultVolume, onVolumeChange);
  const [muted, setMuted] = useControllableState(givenMuted, defaultMuted, onMutedChange);
  const [rate, setRate] = useControllableState(givenRate, defaultRate, onRateChange);
  const [loop, setLoop] = useControllableState(givenLoop, defaultLoop, onLoopChange);

  const { playing, buffering, position, duration, error } = state;
  const seekable = Number.isFinite(duration) && duration > 0;

  /** Reads the element, shows what changed and reports it. */
  const sync = () => {
    const media = video.current;
    if (!media) return;
    const was = last.current;
    const now = readPlayback(media);
    if (same(was, now)) return;
    last.current = now;
    setState(now);
    if (now.duration !== was.duration) onDurationChange?.(now.duration);
    if (now.position !== was.position) onPositionChange?.(now.position);
    if (now.playing !== was.playing) onPlayingChange?.(now.playing);
    if (now.error && !was.error) onError?.(now.error);
  };
  const tick = useEffectEvent(sync);

  const play = useCallback(() => {
    // Refused when a pause, a new src or an error comes first; the element's own events report each of those.
    video.current?.play().catch(() => undefined);
  }, []);

  const release = useCallback(() => {
    const media = video.current;
    pendingSeek.current = undefined;
    if (!media?.hasAttribute("src")) return;
    media.pause();
    media.removeAttribute("src");
    // Only load() without a src closes the old file.
    media.load();
  }, []);

  const open = useCallback(
    (url: string | undefined, start: boolean) => {
      release();
      if (!url || !video.current) return;
      video.current.src = url;
      if (start) play();
    },
    [play, release],
  );

  const openSrc = useEffectEvent((url: string | undefined) => {
    open(url, autoPlay);
  });
  useEffect(() => {
    openSrc(src);
    return release;
  }, [src, release]);

  useEffect(() => {
    const media = video.current;
    if (!media) return;
    media.volume = Math.min(1, Math.max(0, volume / 100));
    media.muted = muted;
    media.loop = loop;
    // Opening a file resets the rate to the default one.
    media.defaultPlaybackRate = rate;
    media.playbackRate = rate;
  }, [volume, muted, loop, rate]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => { tick(); }, TICK_MS);
    return () => { clearInterval(timer); };
  }, [playing]);

  const seek = useCallback((seconds: number) => {
    const media = video.current;
    if (!media || Number.isNaN(seconds)) return;
    const at = Math.max(0, seconds);
    if (media.readyState === HTMLMediaElement.HAVE_NOTHING) pendingSeek.current = at;
    else media.currentTime = Math.min(at, media.duration);
  }, []);
  const seekBy = useCallback(
    (seconds: number) => { seek((pendingSeek.current ?? video.current?.currentTime ?? 0) + seconds); },
    [seek],
  );
  const togglePlay = useCallback(() => {
    if (video.current?.paused === false && !video.current.ended) video.current.pause();
    else play();
  }, [play]);
  const stepFrames = useCallback(
    (frames: number) => {
      const media = video.current;
      if (!media) return;
      media.pause();
      seek(frameTime(media.currentTime, frames, frameRate));
    },
    [seek, frameRate],
  );
  const reload = useCallback(() => { open(src, autoPlay); }, [open, src, autoPlay]);

  useImperativeHandle(
    handle,
    () => ({
      get element() {
        return video.current;
      },
      get position() {
        return pendingSeek.current ?? video.current?.currentTime ?? 0;
      },
      get duration() {
        const length = video.current?.duration ?? 0;
        return Number.isNaN(length) ? 0 : length;
      },
      play,
      pause: () => video.current?.pause(),
      togglePlay,
      seek,
      seekBy,
      stepFrames,
      release,
      reload,
    }),
    [play, togglePlay, seek, seekBy, stepFrames, release, reload],
  );

  const onOpened = () => {
    const at = pendingSeek.current;
    pendingSeek.current = undefined;
    if (at !== undefined) seek(at);
    sync();
  };

  const changeVolume = (next: number) => {
    setVolume(Math.min(100, Math.max(0, next)));
    if (muted) setMuted(false);
  };

  /** Where a slider key takes the position, or undefined for another key. */
  const seekKey = (event: KeyboardEvent): (() => void) | undefined => {
    const step = event.shiftKey ? largeSeekStep : seekStep;
    switch (event.key) {
      case "ArrowLeft":
        return () => { seekBy(-step); };
      case "ArrowRight":
        return () => { seekBy(step); };
      case "Home":
        return () => { seek(0); };
      case "End":
        return () => { seek(duration); };
      default:
        return undefined;
    }
  };

  const playbackKey = (event: KeyboardEvent): (() => void) | undefined => {
    switch (event.key.toLowerCase()) {
      case " ":
        return togglePlay;
      case "m":
        return () => { setMuted(!muted); };
      case "l":
        return () => { setLoop(!loop); };
      case ",":
        return () => { stepFrames(-1); };
      case ".":
        return () => { stepFrames(1); };
      case "<":
        return () => { setRate(nextRate(rates, rate, -1)); };
      case ">":
        return () => { setRate(nextRate(rates, rate, 1)); };
      default:
        return undefined;
    }
  };

  const volumeKey = (event: KeyboardEvent): (() => void) | undefined => {
    if (event.key === "ArrowUp") return () => { changeVolume(volume + 5); };
    if (event.key === "ArrowDown") return () => { changeVolume(volume - 5); };
    return undefined;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    const target = event.target as HTMLElement;
    const part = target.closest<HTMLElement>("[data-part]")?.dataset.part;
    const slider = target instanceof HTMLInputElement && target.type === "range";
    // Text fields and the speed list keep every key; a focused button keeps Space.
    if (target.isContentEditable || target.closest("textarea, select, [role=combobox], [role=listbox]")) return;
    if (target instanceof HTMLInputElement && !slider) return;
    if (event.key === " " && target.closest("button")) return;

    let run: (() => void) | undefined;
    // A slider someone tabbed to moves with its own keys whatever `keys` says.
    if (part === "seek") run = seekKey(event);
    if (!run && keys !== "none") run = playbackKey(event);
    if (!run && keys === "all" && !slider) run = seekKey(event) ?? volumeKey(event);
    if (!run) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat && [" ", "m", "l"].includes(event.key.toLowerCase())) return;
    run();
  };

  /** The mouse leaves focus on the player, not on the slider or button it used, so the keys mean the same after it. */
  const focusAfterPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (!(event.target as HTMLElement).closest(".ma-range, .ma-btn")) return;
    window.addEventListener("pointerup", () => { root.current?.focus({ preventScroll: true }); }, { once: true });
  };

  const idle = !src || error !== undefined;
  const clock = seekable ? `${formatTime(position)} / ${formatTime(duration)}` : duration > 0 ? formatTime(position) : "";
  const speeds = [...new Set([...rates, rate])].sort((a, b) => a - b).map((value) => ({ value, label: `${String(value)}×` }));

  return (
    <div
      role="group"
      aria-label="Player"
      tabIndex={0}
      {...rest}
      ref={mergeRefs(root, ref)}
      className={cx("ma-videoplayer", className)}
      onKeyDown={handleKeyDown}
    >
      <div className="ma-videoplayer__stage">
        {/* src is set by the effect above: React dropping the attribute would leave the old file open. */}
        <video
          ref={video}
          className="ma-videoplayer__media"
          poster={poster}
          preload="auto"
          playsInline
          onClick={(event) => {
            // A double-click plays or pauses once.
            if (event.detail <= 1 && !idle) togglePlay();
          }}
          onLoadedMetadata={onOpened}
          onLoadStart={sync}
          onLoadedData={sync}
          onDurationChange={sync}
          onTimeUpdate={sync}
          onSeeking={sync}
          onSeeked={sync}
          onPlay={sync}
          onPlaying={sync}
          onPause={sync}
          onWaiting={sync}
          onCanPlay={sync}
          onSuspend={sync}
          onEmptied={sync}
          onError={sync}
          onEnded={() => {
            sync();
            onEnded?.();
          }}
        />
        {buffering && (
          <div className="ma-videoplayer__state ma-videoplayer__state--buffering">
            <Spinner size="lg" label="Buffering" />
          </div>
        )}
        {error && (
          <div className="ma-videoplayer__state" role="alert">
            <span>{error.message}</span>
            <Button size="sm" onClick={reload}>
              Try again
            </Button>
          </div>
        )}
      </div>
      {transport && (
        <div className="ma-videoplayer__transport" onPointerDown={focusAfterPointer}>
          <IconButton
            id={ids?.playPause}
            icon={playing ? ICONS.pause : ICONS.play}
            label={playing ? "Pause" : "Play"}
            disabled={idle}
            onClick={togglePlay}
          />
          <Range
            id={ids?.seek}
            data-part="seek"
            className="ma-videoplayer__seek"
            aria-label="Position"
            max={seekable ? duration : 1}
            step={0.01}
            value={seekable ? position : 0}
            formatValue={formatTime}
            disabled={!seekable || idle}
            onValueChange={seek}
          />
          <span id={ids?.time} className="ma-videoplayer__time">
            {clock}
          </span>
          <IconButton
            id={ids?.mute}
            icon={muted ? ICONS.mute : ICONS.volume}
            label={muted ? "Unmute" : "Mute"}
            onClick={() => { setMuted(!muted); }}
          />
          <Range
            id={ids?.volume}
            className="ma-videoplayer__volume"
            aria-label="Volume"
            title="Volume"
            value={volume}
            onValueChange={changeVolume}
          />
          <Select
            id={ids?.rate}
            className="ma-videoplayer__rate"
            aria-label="Speed"
            title="Speed"
            options={speeds}
            value={rate}
            onValueChange={setRate}
          />
          <IconButton
            id={ids?.loop}
            icon={ICONS.loop}
            label="Loop"
            toggle
            pressed={loop}
            onPressedChange={setLoop}
          />
        </div>
      )}
      {children}
    </div>
  );
}
