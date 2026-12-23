import type { Session } from "electron";
import { permissionRule } from "./permissionRule.js";

/**
 * Denies every permission (camera, microphone, notifications, geolocation, clipboard read, HID, serial, USB...)
 * unless the request comes from `appOrigin` and it is in `allowed` or is writing text to the clipboard.
 */
export function denyPermissionsByDefault(session: Session, appOrigin: string, allowed: readonly string[] = []): void {
  const grants = permissionRule(appOrigin, allowed);
  session.setPermissionRequestHandler((_contents, permission, callback, details) => {
    callback(grants(permission, details.requestingUrl));
  });
  session.setPermissionCheckHandler((_contents, permission, requestingOrigin) => grants(permission, requestingOrigin));
  session.setDevicePermissionHandler(() => false);
}
