import { Sidebar, TitleBar, usePlatform } from "@mindattic/electron-react";
import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PaletteHost } from "../commands/PaletteHost.js";
import { ConnectionBanner } from "../connection/ConnectionBanner.js";
import type { AreaContribution } from "../contributions.js";
import { connectNativeMenus } from "../menus/menuBridge.js";
import { TitleBarMenu } from "../menus/TitleBarMenu.js";
import type { Registered } from "../registry.js";
import { areaIdOf } from "../routing/areas.js";
import { PageView, RouteScope, useRoute, type Route } from "../routing/router.js";
import { useShell } from "../ShellContext.js";
import { AreaTabs } from "./AreaTabs.js";
import { PanelHost, PanelsProvider, PanelToggles } from "./PanelHost.js";
import { SidebarNav } from "./SidebarNav.js";
import { StatusItems } from "./StatusItems.js";

export interface AppFrameProps {
  /** The TitleBar's title, e.g. one that follows the app's version. Default: the app's title. */
  readonly title?: ReactNode;
  /** The TitleBar's menu slot. Default: the app menu contributions (TitleBarMenu), also sent to Main as native menus. */
  readonly menu?: ReactNode;
  /** The TitleBar's actions slot, before the caption buttons. */
  readonly actions?: ReactNode;
  /** Content centred in the TitleBar, e.g. a search box; it takes clicks instead of dragging. */
  readonly titleBarCenter?: ReactNode;
  /** Content pinned to the bottom of the sidebar (of every area's sidebar). */
  readonly sidebarFooter?: ReactNode;
  /** Status bar content after the contributed start items. */
  readonly statusBarStart?: ReactNode;
  /** Status bar content after the contributed end items, before the panel toggles. */
  readonly statusBarEnd?: ReactNode;
  /** Shown in the page area when no page matches. */
  readonly notFound?: ReactNode;
  /** Prefix for the saved sidebar and panel layout. Default "ma-shell". */
  readonly persistKey?: string;
}

type NativeFrameBarProps = Pick<AppFrameProps, "menu" | "actions" | "titleBarCenter">;

/**
 * Under the OS's own frame: the contributed menus go to Main as the native app menu, and only a custom menu, the
 * actions or the centred content show, in a toolbar row; with none of them there is no row.
 */
function NativeFrameBar({ menu, actions, titleBarCenter }: NativeFrameBarProps) {
  const { registry } = useShell();
  const contributed = menu === undefined;
  useEffect(() => (contributed ? connectNativeMenus(registry) : undefined), [registry, contributed]);
  if (contributed && actions === undefined && titleBarCenter === undefined) return null;
  return (
    <div className="ma-shell__toolbar">
      {menu}
      <div className="ma-shell__titlebar-center">{titleBarCenter}</div>
      {actions}
    </div>
  );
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
  /** Where the area's panel toggles go in the status bar while it shows; null while hidden. */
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

type AreasProps = Pick<AppFrameProps, "sidebarFooter" | "notFound" | "statusBarStart" | "statusBarEnd"> & {
  readonly persistKey: string;
};

/** The area tabs, the routed area, every keepAlive area opened so far (hidden and inert), and the status bar. */
function Areas({ sidebarFooter, notFound, statusBarStart, statusBarEnd, persistKey }: AreasProps) {
  const { registry } = useShell();
  const route = useRoute();
  const [toggles, setToggles] = useState<HTMLElement | null>(null);
  const [kept] = useState(() => new Map<string, Route>());
  if (route.area?.keepAlive) kept.set(route.area.id, route);
  return (
    <>
      <AreaTabs />
      {registry.areas.map((area) => {
        const active = area.id === route.area?.id;
        const shown = active ? route : kept.get(area.id);
        if (!shown) return null;
        return (
          <div key={area.id} className="ma-shell-keep" hidden={!active} inert={!active}>
            <RouteScope route={shown}>
              <AreaBody
                area={area}
                sidebarFooter={sidebarFooter}
                notFound={notFound}
                persistKey={persistKey}
                toggles={active ? toggles : null}
              />
            </RouteScope>
          </div>
        );
      })}
      <StatusItems
        start={statusBarStart}
        end={
          <>
            {statusBarEnd}
            <span ref={setToggles} className="ma-shell__panel-toggles" />
          </>
        }
      />
    </>
  );
}

/**
 * The standard layout every app gets: TitleBar (title, icon, the contributed menus; under the OS's own frame, the
 * native app menu instead, see NativeFrameBar), the Sidebar with the contributed pages, the routed
 * page area with its side and bottom panels, and the StatusBar with the contributed items and a toggle per panel.
 * With areas, a tab strip under the title bar switches them, and the sidebar, pages and panels are the routed area's.
 * The slot props add the app's own content to the frame; mountApp passes them as `frame`.
 * DialogHost and ToastHost are mounted once by ShellRoot around it.
 */
export function AppFrame({
  title,
  menu,
  actions,
  titleBarCenter,
  sidebarFooter,
  statusBarStart,
  statusBarEnd,
  notFound,
  persistKey = "ma-shell",
}: AppFrameProps) {
  const app = useShell();
  const { icon, registry } = app;
  const { capabilities } = usePlatform();
  return (
    <div className="ma-shell">
      {capabilities.nativeFrame ? (
        <NativeFrameBar menu={menu} actions={actions} titleBarCenter={titleBarCenter} />
      ) : (
        <TitleBar title={title ?? app.title} icon={icon} menu={menu ?? <TitleBarMenu />} actions={actions}>
          {titleBarCenter !== undefined && (
            <div className="ma-shell__titlebar-center ma-titlebar__no-drag">{titleBarCenter}</div>
          )}
        </TitleBar>
      )}
      <ConnectionBanner />
      {registry.areas.length > 0 ? (
        <Areas
          sidebarFooter={sidebarFooter}
          notFound={notFound}
          statusBarStart={statusBarStart}
          statusBarEnd={statusBarEnd}
          persistKey={persistKey}
        />
      ) : (
        <PanelsProvider persistKey={`${persistKey}.panels.open`}>
          <Body
            sidebarFooter={sidebarFooter}
            notFound={notFound}
            persistKey={persistKey}
            panelsKey={`${persistKey}.panels`}
          />
          <StatusItems
            start={statusBarStart}
            end={
              <>
                {statusBarEnd}
                <PanelToggles />
              </>
            }
          />
        </PanelsProvider>
      )}
      <PaletteHost persistKey={persistKey} />
    </div>
  );
}
