import type { Session } from "electron";

/**
 * Denies every permission (camera, microphone, notifications, geolocation, clipboard read, HID, serial, USB...)
 * unless it is in `allowed` and the request comes from `appOrigin`.
 */
export function denyPermissionsByDefault(session: Session, appOrigin: string, allowed: readonly string[] = []): void {
  const permitted = new Set(allowed);
  const fromApp = (url: string | undefined): boolean => {
    if (!url) return false;
    try {
      return new URL(url).origin === appOrigin;
    } catch {
      return false;
    }
  };
  session.setPermissionRequestHandler((_contents, permission, callback, details) => {
    callback(permitted.has(permission) && fromApp(details.requestingUrl));
  });
  session.setPermissionCheckHandler((_contents, permission, requestingOrigin) => {
    return permitted.has(permission) && fromApp(requestingOrigin);
  });
  session.setDevicePermissionHandler(() => false);
}
