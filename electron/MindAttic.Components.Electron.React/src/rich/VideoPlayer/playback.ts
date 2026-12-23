/** What a media element is doing, read from the element itself so it can never disagree with it. */
export interface PlaybackState {
  readonly playing: boolean;
  readonly ended: boolean;
  /** Waiting for data: the first frame, or more to go on playing or finish a seek. */
  readonly buffering: boolean;
  /** Seconds. */
  readonly position: number;
  /** Seconds; 0 until it is known, Infinity for a live stream. */
  readonly duration: number;
  readonly error: PlaybackError | undefined;
}

/** Why a URL didn't play. "unsupported" is also what Chromium reports for a missing file. */
export interface PlaybackError {
  readonly reason: "aborted" | "network" | "decode" | "unsupported";
  /** For the user. */
  readonly message: string;
  /** Chromium's own words, for a log. */
  readonly detail: string;
}

export const IDLE: PlaybackState = { playing: false, ended: false, buffering: false, position: 0, duration: 0, error: undefined };

const ERRORS: Readonly<Record<number, Omit<PlaybackError, "detail">>> = {
  1: { reason: "aborted", message: "Loading was stopped." },
  2: { reason: "network", message: "The file stopped loading." },
  3: { reason: "decode", message: "The file is damaged or uses a format that can't be played." },
  4: { reason: "unsupported", message: "The file is missing or in a format that can't be played." },
};

function readError(media: HTMLMediaElement): PlaybackError | undefined {
  const { error } = media;
  if (!error) return undefined;
  return { reason: "unsupported", message: "The file can't be played.", ...ERRORS[error.code], detail: error.message };
}

export function readPlayback(media: HTMLMediaElement): PlaybackState {
  const error = readError(media);
  const running = !media.paused && !media.ended && !error;
  const opening = media.networkState === HTMLMediaElement.NETWORK_LOADING && media.readyState < HTMLMediaElement.HAVE_CURRENT_DATA;
  return {
    playing: running,
    ended: media.ended,
    buffering: !error && (opening || (running && media.readyState < HTMLMediaElement.HAVE_FUTURE_DATA)),
    position: media.currentTime,
    duration: Number.isNaN(media.duration) ? 0 : media.duration,
    error,
  };
}

/** m:ss, or h:mm:ss from an hour up, as WPF Media.Viewer's clock. */
export function formatClock(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const pad = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours > 0 ? `${String(hours)}:${pad(minutes)}:${pad(total % 60)}` : `${String(minutes)}:${pad(total % 60)}`;
}

/** The start of the frame `frames` away from the one shown at `position`, a hair inside it so rounding can't miss it. */
export function frameTime(position: number, frames: number, frameRate: number): number {
  const shown = Math.floor(position * frameRate + 0.01);
  return Math.max(0, (shown + frames) / frameRate + 0.00001);
}

/** The next rate up (1) or down (-1) from `rate`, or `rate` at the end of the list. */
export function nextRate(rates: readonly number[], rate: number, direction: 1 | -1): number {
  const beyond = rates.filter((each) => (direction > 0 ? each > rate : each < rate));
  if (beyond.length === 0) return rate;
  return direction > 0 ? Math.min(...beyond) : Math.max(...beyond);
}
