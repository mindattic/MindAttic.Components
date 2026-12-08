import { cx, IconButton, Splitter, StatusBarItem, usePersistedState } from "@mindattic/electron-react";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { PanelArea, PanelContribution } from "../contributions.js";
import type { Registered } from "../registry.js";
import { useShell } from "../ShellContext.js";

/** Segoe Fluent Icons ChromeClose. */
const CLOSE = "";

/** Opens and closes contributed panels; one panel shows per area at a time. */
export interface Panels {
  /** The panels this provider manages: the registry's, or those of its area. */
  readonly available: readonly Registered<PanelContribution>[];
  /** The open panel's id per area. */
  readonly open: Readonly<Partial<Record<PanelArea, string>>>;
  readonly isOpen: (id: string) => boolean;
  readonly show: (id: string) => void;
  readonly hide: (id: string) => void;
  readonly toggle: (id: string) => void;
}

const PanelsContext = createContext<Panels | undefined>(undefined);

/** The panel controls from the nearest PanelsProvider. */
export function usePanels(): Panels {
  const panels = useContext(PanelsContext);
  if (!panels) throw new Error("usePanels must be called inside a <PanelsProvider>.");
  return panels;
}

function areaOf(panel: PanelContribution): PanelArea {
  return panel.area ?? "side";
}

function firstOpen(panels: readonly PanelContribution[]): Partial<Record<PanelArea, string>> {
  const open: Partial<Record<PanelArea, string>> = {};
  for (const panel of panels) if (panel.defaultOpen && !open[areaOf(panel)]) open[areaOf(panel)] = panel.id;
  return open;
}

function Panel({ panel, onClose }: { readonly panel: Registered<PanelContribution>; readonly onClose: () => void }) {
  const Content = panel.component;
  return (
    <section
      className={`ma-shell-panel ma-shell-panel--${areaOf(panel)}`}
      aria-label={panel.title}
      data-panel={panel.id}
    >
      <header className="ma-shell-panel__header">
        <span className="ma-shell-panel__title">{panel.title}</span>
        <IconButton icon={CLOSE} label={`Close ${panel.title}`} onClick={onClose} />
      </header>
      <div className="ma-shell-panel__body">
        <Content />
      </div>
    </section>
  );
}

export interface PanelsProviderProps {
  /** Saves which panels are open under this key. Default "ma-shell.panels.open". */
  readonly persistKey?: string;
  /** The panels it manages. Default: every contributed panel. */
  readonly panels?: readonly Registered<PanelContribution>[];
  readonly children?: ReactNode;
}

/** Keeps which contributed panel is open per area (first start: the defaultOpen ones) for usePanels(). */
export function PanelsProvider({
  persistKey = "ma-shell.panels.open",
  panels: managed,
  children,
}: PanelsProviderProps) {
  const { registry } = useShell();
  const available = managed ?? registry.panels;
  const [open, setOpen] = usePersistedState<Partial<Record<PanelArea, string>>>(persistKey, () => firstOpen(available));

  const panels = useMemo<Panels>(() => {
    const find = (id: string) => available.find((panel) => panel.id === id);
    const isOpen = (id: string) => Object.values(open).includes(id);
    const set = (id: string, show: boolean) => {
      const panel = find(id);
      if (!panel) return;
      const area = areaOf(panel);
      setOpen((current) => {
        if (show) return { ...current, [area]: id };
        if (current[area] !== id) return current;
        const { [area]: _closed, ...rest } = current;
        return rest;
      });
    };
    return {
      available,
      open,
      isOpen,
      show: (id) => {
        set(id, true);
      },
      hide: (id) => {
        set(id, false);
      },
      toggle: (id) => {
        set(id, !isOpen(id));
      },
    };
  }, [available, open, setOpen]);

  return <PanelsContext value={panels}>{children}</PanelsContext>;
}

export interface PanelHostProps {
  /** Saves the panel sizes under this key prefix. Default "ma-shell.panels". */
  readonly persistKey?: string;
  /** The page area the panels open beside and below. */
  readonly children?: ReactNode;
}

/**
 * Lays the open panels (from the PanelsProvider above it) around the page area: a side panel to its right and a
 * bottom panel below, each behind a Splitter. The splitters stay mounted while their area is closed, so opening a
 * panel never remounts the page.
 */
export function PanelHost({ persistKey = "ma-shell.panels", children }: PanelHostProps) {
  const panels = usePanels();
  const { open, available } = panels;
  const side = available.find((panel) => panel.id === open.side);
  const bottom = available.find((panel) => panel.id === open.bottom);

  const hasArea = (area: PanelArea) => available.some((panel) => areaOf(panel) === area);

  let area: ReactNode = <div className="ma-shell__page-area">{children}</div>;
  if (hasArea("bottom")) {
    area = (
      <Splitter
        orientation="vertical"
        className={cx("ma-shell-split", !bottom && "ma-shell-split--closed")}
        defaultSize={70}
        persistKey={`${persistKey}.bottom`}
        handleLabel="Resize bottom panel"
        collapsible={false}
      >
        {[
          area,
          bottom && (
            <Panel
              key={bottom.id}
              panel={bottom}
              onClose={() => {
                panels.hide(bottom.id);
              }}
            />
          ),
        ]}
      </Splitter>
    );
  }
  if (hasArea("side")) {
    area = (
      <Splitter
        className={cx("ma-shell-split", !side && "ma-shell-split--closed")}
        defaultSize={75}
        persistKey={`${persistKey}.side`}
        handleLabel="Resize side panel"
        collapsible={false}
      >
        {[
          area,
          side && (
            <Panel
              key={side.id}
              panel={side}
              onClose={() => {
                panels.hide(side.id);
              }}
            />
          ),
        ]}
      </Splitter>
    );
  }
  return area;
}

/** A status bar toggle per contributed panel. */
export function PanelToggles() {
  const panels = usePanels();
  return (
    <>
      {panels.available.map((panel) => (
        <StatusBarItem
          key={panel.id}
          icon={panel.icon}
          title={panels.isOpen(panel.id) ? `Hide ${panel.title}` : `Show ${panel.title}`}
          aria-pressed={panels.isOpen(panel.id)}
          onClick={() => {
            panels.toggle(panel.id);
          }}
        >
          {(panel.icon === undefined || panel.icon === null) && panel.title}
        </StatusBarItem>
      ))}
    </>
  );
}
