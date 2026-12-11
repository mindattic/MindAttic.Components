import { useState, type ComponentPropsWithRef } from "react";
import { cx } from "../../cx.js";

export interface AvatarProps extends Omit<ComponentPropsWithRef<"span">, "children"> {
  /** The person or thing; its initials show when there is no picture, and it is the accessible name. */
  readonly name: string;
  /** A picture URL; a picture that fails to load falls back to the initials. */
  readonly src?: string;
  /** 20, 24, 32 or 48 px. Default "md" (32). */
  readonly size?: "xs" | "sm" | "md" | "lg";
  /** A presence dot at the bottom right. */
  readonly status?: "online" | "busy" | "away" | "offline";
  /** Square with rounded corners (an app, a repo) instead of a circle. Default false. */
  readonly square?: boolean;
}

/** Token colours an initials avatar picks from, by a hash of its name, so a name keeps its colour. */
const TONES = ["--ma-accent", "--ma-good", "--ma-other", "--ma-rec", "--ma-link", "--ma-warn", "--ma-star"] as const;

function initials(name: string): string {
  const words = name.trim().split(/[\s._@-]+/).filter(Boolean);
  if (words.length === 0) return "?";
  const firstWord = words[0] ?? "";
  const lastWord = words[words.length - 1] ?? "";
  // eslint-disable-next-line @typescript-eslint/no-misused-spread -- an initial is the first code point; whole graphemes are not needed.
  const first = [...firstWord][0] ?? "";
  // eslint-disable-next-line @typescript-eslint/no-misused-spread -- an initial is the first code point; whole graphemes are not needed.
  const last = words.length > 1 ? ([...lastWord][0] ?? "") : "";
  return (first + last).toUpperCase();
}

function tone(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) | 0;
  return `var(${String(TONES[Math.abs(hash) % TONES.length])})`;
}

/** A picture or the initials of a name in a token-coloured circle, with an optional presence dot. */
export function Avatar({ name, src, size = "md", status, square = false, className, style, title, ...rest }: AvatarProps) {
  const [failed, setFailed] = useState<string | undefined>(undefined);
  const picture = src !== undefined && failed !== src;
  const label = status ? `${name} (${status})` : name;
  return (
    <span
      {...rest}
      role="img"
      aria-label={label}
      title={title ?? label}
      className={cx("ma-avatar", `ma-avatar--${size}`, square && "ma-avatar--square", className)}
      style={picture ? style : { ...style, ["--ma-avatar-tone" as string]: tone(name) }}
    >
      {picture ? (
        <img className="ma-avatar__image" src={src} alt="" onError={() => { setFailed(src); }} />
      ) : (
        <span className="ma-avatar__initials" aria-hidden="true">
          {initials(name)}
        </span>
      )}
      {status && <span className={cx("ma-avatar__status", `ma-avatar__status--${status}`)} aria-hidden="true" />}
    </span>
  );
}
