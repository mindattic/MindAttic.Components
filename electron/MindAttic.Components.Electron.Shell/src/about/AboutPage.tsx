import { Button, BridgeContext, toast, useConnectionState, type BridgeContextValue } from "@mindattic/electron-react";
import { useContext, useEffect, useState, type ReactNode } from "react";
import { useShell } from "../ShellContext.js";
import {
  formatDiagnostics,
  kitVersion,
  mainAppInfo,
  operatingSystem,
  runtimeVersions,
  type Diagnostics,
} from "./diagnostics.js";
import type { AppInfo } from "@mindattic/electron-bridge";

function Backend({ bridge, children }: { readonly bridge: BridgeContextValue; readonly children: (backend: Diagnostics["backend"]) => ReactNode }) {
  const { state } = useConnectionState();
  const hello = state === "open" ? bridge.bridge.client.hello : undefined;
  return children(hello && { host: hello.host, hostVersion: hello.hostVersion, protocolVersion: hello.protocolVersion });
}

function Row({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <>
      <dt className="ma-about__term">{label}</dt>
      <dd className="ma-about__value">{value}</dd>
    </>
  );
}

/**
 * The About page: the app's icon, name, version, description, copyright and links, the backend's name, version and
 * protocol from hello (or that none is connected), the Electron, Chromium and kit versions, and Copy diagnostics.
 */
export function AboutPage() {
  const { name, title, icon, about = {} } = useShell();
  const bridge = useContext(BridgeContext);
  const [info, setInfo] = useState<AppInfo | undefined>(undefined);

  useEffect(() => {
    let live = true;
    void mainAppInfo().then((result) => live && setInfo(result));
    return () => {
      live = false;
    };
  }, []);

  const render = (backend: Diagnostics["backend"]) => {
    const diagnostics: Diagnostics = {
      app: { name: title || name, version: about.version ?? info?.version, copyright: about.copyright },
      backend,
      runtime: runtimeVersions(),
      kit: kitVersion,
      os: operatingSystem(),
      platform: info?.platform,
      logFolder: about.logFolder,
    };
    const copy = () =>
      navigator.clipboard
        .writeText(formatDiagnostics(diagnostics))
        .then(() => toast({ kind: "success", message: "Diagnostics copied to the clipboard." }))
        .catch(() => toast({ kind: "error", message: "Copying the diagnostics failed." }));
    return (
      <div className="ma-about">
        <header className="ma-about__header">
          {(about.icon ?? icon) != null && (
            <span className="ma-about__icon ma-icon" aria-hidden="true">
              {about.icon ?? icon}
            </span>
          )}
          <div>
            <h1 className="ma-about__name">{diagnostics.app.name}</h1>
            <p className="ma-about__version">{diagnostics.app.version ? `Version ${diagnostics.app.version}` : "Version unknown"}</p>
          </div>
        </header>
        {about.description && <p className="ma-about__description">{about.description}</p>}
        <dl className="ma-about__facts">
          <Row label="Backend" value={backend ? `${backend.host} ${backend.hostVersion}` : "Not connected"} />
          {backend && <Row label="Protocol" value={String(backend.protocolVersion)} />}
          <Row label="Electron" value={diagnostics.runtime.electron ?? "Unknown"} />
          <Row label="Chromium" value={diagnostics.runtime.chromium ?? "Unknown"} />
          <Row label="MindAttic kit" value={kitVersion} />
        </dl>
        {about.links && about.links.length > 0 && (
          <ul className="ma-about__links">
            {about.links.map((link) => (
              <li key={link.href}>
                <a href={link.href} target="_blank" rel="noreferrer">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        )}
        {about.copyright && <p className="ma-about__copyright">{about.copyright}</p>}
        <div>
          <Button onClick={() => void copy()}>Copy diagnostics</Button>
        </div>
      </div>
    );
  };

  return bridge ? <Backend bridge={bridge}>{render}</Backend> : render(undefined);
}
