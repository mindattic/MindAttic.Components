import { Sidebar, TitleBar } from "@mindattic/electron-react";
import type { ReactNode } from "react";
import { PaletteHost } from "../commands/PaletteHost.js";
import { ConnectionBanner } from "../connection/ConnectionBanner.js";
import { TitleBarMenu } from "../menus/TitleBarMenu.js";
import { PageView } from "../routing/router.js";
import { useShell } from "../ShellContext.js";
import { PanelHost, PanelsProvider, PanelToggles } from "./PanelHost.js";
import { SidebarNav } from "./SidebarNav.js";
import { StatusItems } from "./StatusItems.js";

export interface AppFrameProps {
  /** The TitleBar's menu slot. Default: the app menu contributions (TitleBarMenu), also sent to Main as native menus. */
  readonly menu?: ReactNode;
  /** The TitleBar's actions slot, before the caption buttons. */
  readonly actions?: ReactNode;
  /** Content pinned to the bottom of the sidebar. */
  readonly sidebarFooter?: ReactNode;
  /** Shown in the page area when no page matches. */
  readonly notFound?: ReactNode;
  /** Prefix for the saved sidebar and panel layout. Default "ma-shell". */
  readonly persistKey?: string;
}

/**
 * The standard layout every app gets: TitleBar (title, icon, the contributed menus), the Sidebar with the contributed pages, the routed
 * page area with its side and bottom panels, and the StatusBar with the contributed items and a toggle per panel.
 * DialogHost and ToastHost are mounted once by ShellRoot around it.
 */
export function AppFrame({ menu, actions, sidebarFooter, notFound, persistKey = "ma-shell" }: AppFrameProps) {
  const { title, icon } = useShell();
  return (
    <div className="ma-shell">
      <TitleBar title={title} icon={icon} menu={menu ?? <TitleBarMenu />} actions={actions} />
      <ConnectionBanner />
      <PanelsProvider persistKey={`${persistKey}.panels.open`}>
        <div className="ma-shell__body">
          <Sidebar label="Navigation" persistKey={`${persistKey}.sidebar`} footer={sidebarFooter}>
            <SidebarNav />
          </Sidebar>
          <PanelHost persistKey={`${persistKey}.panels`}>
            <main className="ma-shell__page">
              <PageView notFound={notFound} />
            </main>
          </PanelHost>
        </div>
        <StatusItems end={<PanelToggles />} />
      </PanelsProvider>
      <PaletteHost persistKey={persistKey} />
    </div>
  );
}
