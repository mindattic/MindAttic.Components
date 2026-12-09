import type { AppInfo } from "@mindattic/electron-bridge";
import { Badge, Button, usePlatform, type ShellApi } from "@mindattic/electron-react";
import { useEffect, useState } from "react";

/** A ShellApi member and the call that tries it; `run` is undefined when the shell does not have the member. */
interface Member {
  readonly name: keyof ShellApi;
  readonly does: string;
  readonly run?: () => unknown;
}

function members(shell: ShellApi): Member[] {
  const { window, dialog, menus, deepLinks, shortcuts, zoom, notify, openWindow, pathForFile } = shell;
  return [
    { name: "pickFiles", does: "Choose files", run: () => shell.pickFiles({ multiple: true }) },
    { name: "openExternal", does: "Open tauri.app outside the app", run: () => shell.openExternal("https://tauri.app/") },
    { name: "appInfo", does: "Read the app's name, version and platform", run: () => shell.appInfo() },
    { name: "window", does: "Maximize or restore the window", run: window && (() => window.toggleMaximize()) },
    { name: "dialog", does: "Open the native file dialog", run: dialog && (() => dialog.openFile()) },
    {
      name: "menus",
      does: "Show a native context menu",
      run: menus && (() => menus.popupContextMenu({ menu: [{ id: "sample.item", label: "A menu item" }] })),
    },
    { name: "deepLinks", does: "Take the link the app was started with", run: deepLinks && (() => deepLinks.takeDeepLink()) },
    { name: "shortcuts", does: "Read the registered shortcuts", run: shortcuts && (() => shortcuts.shortcuts()) },
    { name: "zoom", does: "Read the zoom factor", run: zoom && (() => zoom.get()) },
    {
      name: "notify",
      does: "Show a system notification",
      run: notify && (() => notify({ title: "MindAttic Tauri Sample", body: "A notification from the Sample." })),
    },
    { name: "openWindow", does: "Open this page in another window", run: openWindow && (() => openWindow("/")) },
    {
      name: "pathForFile",
      does: "Choose a file and read its path",
      run: pathForFile && (async () => (await shell.pickFiles()).map((picked) => picked.file && pathForFile(picked.file))),
    },
  ];
}

function show(value: unknown): string {
  return value === undefined ? "done" : JSON.stringify(value, (_key, inner: unknown) => (inner instanceof File ? `File(${inner.size} bytes)` : inner));
}

/** What the shell reports (kind, capability flags, app info, versions) and a button per ShellApi member that tries it. */
export function ShellPage() {
  const shell = usePlatform();
  const [info, setInfo] = useState<AppInfo>();
  const [results, setResults] = useState<Readonly<Record<string, string>>>({});
  useEffect(() => {
    void shell.appInfo().then(setInfo);
  }, [shell]);

  const attempt = async (member: Member) => {
    let result: string;
    try {
      result = show(await member.run?.());
    } catch (error) {
      result = `failed: ${error instanceof Error ? error.message : String(error)}`;
    }
    setResults((before) => ({ ...before, [member.name]: result }));
  };

  return (
    <div className="sample-page">
      <section>
        <h1>Shell</h1>
        <table>
          <tbody>
            <tr>
              <th scope="row">kind</th>
              <td data-shell="kind">{shell.kind}</td>
            </tr>
            {(["name", "version", "platform"] as const).map((key) => (
              <tr key={key}>
                <th scope="row">appInfo.{key}</th>
                <td data-shell={`appInfo.${key}`}>{info?.[key] ?? ""}</td>
              </tr>
            ))}
            {Object.entries(shell.versions ?? {}).map(([name, version]) => (
              <tr key={name}>
                <th scope="row">versions.{name}</th>
                <td data-shell={`versions.${name}`}>{version ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h2>Capabilities</h2>
        <table>
          <tbody>
            {Object.entries(shell.capabilities).map(([flag, on]) => (
              <tr key={flag}>
                <th scope="row">{flag}</th>
                <td data-shell={`capabilities.${flag}`}>
                  <Badge kind={on ? "good" : undefined}>{on ? "on" : "off"}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h2>ShellApi</h2>
        <table>
          <tbody>
            {members(shell).map((member) => (
              <tr key={member.name}>
                <th scope="row">{member.name}</th>
                <td>
                  <Button disabled={!member.run} onClick={() => void attempt(member)}>
                    {member.does}
                  </Button>
                </td>
                <td className="sample-result" data-result={member.name}>
                  {member.run ? results[member.name] : "not in this shell"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
