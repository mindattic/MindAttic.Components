import { Button, toast, useBridges } from "@mindattic/electron-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useShell } from "../ShellContext.js";
import {
  formatDiagnostics,
  kitVersion,
  mainAppInfo,
  operatingSystem,
  runtimeVersions,
  type BackendFacts,
  type Diagnostics,
} from "./diagnostics.js";
import type { AppInfo } from "@mindattic/electron-bridge";

/** Each enclosing backend's label and hello (while its connection is open), re-rendering as their states change. */
function useBackends(): readonly { readonly label: string; readonly backend?: BackendFacts }[] {
  const bridges = useBridges();
  const subscribe = useCallback(
    (onChange: () => void) => {
      const stops = [...bridges.values()].map((entry) => entry.bridge.connection.status.subscribe(onChange));
      return () => {
        stops.forEach((stop) => {
          stop();
        });
      };
    },
    [bridges],
  );
  const getSnapshot = useCallback(
    () => [...bridges.values()].map((entry) => entry.bridge.connection.status.getSnapshot().state).join("|"),
    [bridges],
  );
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return [...bridges.values()].map((entry) => {
    const hello = entry.bridge.connection.status.getSnapshot().state === "open" ? entry.bridge.client.hello : undefined;
    return {
      label: entry.label ?? entry.name,
      backend: hello && { host: hello.host, hostVersion: hello.hostVersion, protocolVersion: hello.protocolVersion },
    };
  });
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
 * protocol from hello (or that none is connected), the Electron (when the shell is Electron), Chromium and kit
 * versions, and Copy diagnostics.
 */
export function AboutPage() {
  const { name, title, icon, about = {} } = useShell();
  const backends = useBackends();
  const [info, setInfo] = useState<AppInfo | undefined>(undefined);

  useEffect(() => {
    let live = true;
    void mainAppInfo().then((result) => {
      if (live) setInfo(result);
    });
    return () => {
      live = false;
    };
  }, []);

  const backend = backends.length === 1 ? backends[0]?.backend : undefined;
  const diagnostics: Diagnostics = {
    app: { name: title || name, version: about.version ?? info?.version, copyright: about.copyright },
    backend,
    ...(backends.length > 1 ? { backends } : {}),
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
  const shownIcon = about.icon ?? icon;
  return (
    <div className="ma-about">
      <header className="ma-about__header">
        {shownIcon !== undefined && shownIcon !== null && (
          <span className="ma-about__icon ma-icon" aria-hidden="true">
            {shownIcon}
          </span>
        )}
        <div>
          <h1 className="ma-about__name">{diagnostics.app.name}</h1>
          <p className="ma-about__version">
            {diagnostics.app.version ? `Version ${diagnostics.app.version}` : "Version unknown"}
          </p>
        </div>
      </header>
      {about.description && <p className="ma-about__description">{about.description}</p>}
      <dl className="ma-about__facts">
        {backends.length > 1 ? (
          backends.map((entry) => (
            <Row
              key={entry.label}
              label={`Backend ${entry.label}`}
              value={
                entry.backend
                  ? `${entry.backend.host} ${entry.backend.hostVersion} (protocol ${String(entry.backend.protocolVersion)})`
                  : "Not connected"
              }
            />
          ))
        ) : (
          <>
            <Row label="Backend" value={backend ? `${backend.host} ${backend.hostVersion}` : "Not connected"} />
            {backend && <Row label="Protocol" value={String(backend.protocolVersion)} />}
          </>
        )}
        {diagnostics.runtime.electron && <Row label="Electron" value={diagnostics.runtime.electron} />}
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
}
