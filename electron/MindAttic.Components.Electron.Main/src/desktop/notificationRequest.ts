import type { NotificationRequest } from "@mindattic/electron-bridge/preload";
import { commandId } from "../menus/menuModel.js";

const MAX_TITLE_LENGTH = 256;
const MAX_BODY_LENGTH = 4096;

/** Checks a notification request from a renderer and cuts its texts to length. Throws when it is not a valid one. */
export function parseNotificationRequest(raw: unknown): NotificationRequest {
  const request = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const { title, body, link } = request;
  if (typeof title !== "string" || title.length === 0) throw new Error("notify: title must be text.");
  if (body !== undefined && typeof body !== "string") throw new Error("notify: body must be text.");
  if (link !== undefined && typeof link !== "string") throw new Error("notify: link must be text.");
  const command = commandId(request.command);
  if (request.command !== undefined && command === undefined) throw new Error("notify: command must be a command id.");
  if (link !== undefined && command !== undefined) throw new Error("notify: give a link or a command, not both.");
  return {
    title: title.slice(0, MAX_TITLE_LENGTH),
    body: (body ?? "").slice(0, MAX_BODY_LENGTH),
    ...(link !== undefined ? { link } : {}),
    ...(command !== undefined ? { command } : {}),
  };
}
