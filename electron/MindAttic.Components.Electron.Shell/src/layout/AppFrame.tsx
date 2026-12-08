import { Sidebar, TitleBar } from "@mindattic/electron-react";
import { useMemo, useState, type ComponentType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PaletteHost } from "../commands/PaletteHost.js";
import { ConnectionBanner } from "../connection/ConnectionBanner.js";
import type { AreaContribution } from "../contributions.js";
import { TitleBarMenu } from "../menus/TitleBarMenu.js";
import type { Registered } from "../registry.js";
import { areaIdOf } from "../routing/areas.js";
import { PageView, useRoute } from "../routing/router.js";
import { useShell } from "../ShellContext.js";
import { AreaTabs } from "./AreaTabs.js";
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

interface BodyProps {
  readonly sidebar?: false | ComponentType;
  readonly sidebarFooter?: ReactNode;
  readonly notFound?: ReactNode;
  readonly persistKey: string;
  readonly panelsKey: string;
}

function Body({ sidebar, sidebarFooter, notFound, persistKey, panelsKey }: BodyProps) {
  const Content = sidebar === undefined || sidebar === false ? SidebarNav : sidebar;
  return (
    <div className="ma-shell__body">
      {sidebar !== false && (
        <Sidebar label="Navigation" persistKey={`${persistKey}.sidebar`} footer={sidebarFooter}>
          <Content />
        </Sidebar>
      )}
      <PanelHost persistKey={panelsKey}>
        <main className="ma-shell__page">
          <PageView notFound={notFound} />
        </main>
      </PanelHost>
    </div>
  );
}

interface AreaBodyProps {
  readonly area: Registered<AreaContribution>;
  readonly sidebarFooter?: ReactNode;
  readonly notFound?: ReactNode;
  readonly persistKey: string;
  /** Where the area's panel toggles go in the status bar. */
  readonly toggles: HTMLElement | null;
}

/** One area's sidebar, pages and panels; its panel layout is saved under the area's id. */
function AreaBody({ area, sidebarFooter, notFound, persistKey, toggles }: AreaBodyProps) {
  const { registry } = useShell();
  const panels = useMemo(
    () => registry.panels.filter((panel) => areaIdOf(registry.areas, panel) === area.id),
    [registry, area],
  );
  return (
    <PanelsProvider persistKey={`${persistKey}.${area.id}.panels.open`} panels={panels}>
      <Body
        sidebar={area.sidebar}
        sidebarFooter={sidebarFooter}
        notFound={notFound}
        persistKey={persistKey}
        panelsKey={`${persistKey}.${area.id}.panels`}
      />
      {toggles && createPortal(<PanelToggles />, toggles)}
    </PanelsProvider>
  );
}

function Areas({ sidebarFooter, notFound, persistKey }: Omit<AreaBodyProps, "area" | "toggles">) {
  const { area } = useRoute();
  const [toggles, setToggles] = useState<HTMLElement | null>(null);
  return (
    <>
      <AreaTabs />
      {area && (
        <AreaBody
          key={area.id}
          area={area}
          sidebarFooter={sidebarFooter}
          notFound={notFound}
          persistKey={persistKey}
          toggles={toggles}
        />
      )}
      <StatusItems end={<span ref={setToggles} className="ma-shell__panel-toggles" />} />
    </>
  );
}

/**
 * The standard layout every app gets: TitleBar (title, icon, the contributed menus), the Sidebar with the contributed pages, the routed
 * page area with its side and bottom panels, and the StatusBar with the contributed items and a toggle per panel.
 * With areas, a tab strip under the title bar switches them, and the sidebar, pages and panels are the routed area's.
 * DialogHost and ToastHost are mounted once by ShellRoot around it.
 */
export function AppFrame({ menu, actions, sidebarFooter, notFound, persistKey = "ma-shell" }: AppFrameProps) {
  const { title, icon, registry } = useShell();
  return (
    <div className="ma-shell">
      <TitleBar title={title} icon={icon} menu={menu ?? <TitleBarMenu />} actions={actions} />
      <ConnectionBanner />
      {registry.areas.length > 0 ? (
        <Areas sidebarFooter={sidebarFooter} notFound={notFound} persistKey={persistKey} />
      ) : (
        <PanelsProvider persistKey={`${persistKey}.panels.open`}>
          <Body
            sidebarFooter={sidebarFooter}
            notFound={notFound}
            persistKey={persistKey}
            panelsKey={`${persistKey}.panels`}
          />
          <StatusItems end={<PanelToggles />} />
        </PanelsProvider>
      )}
      <PaletteHost persistKey={persistKey} />
    </div>
  );
}
