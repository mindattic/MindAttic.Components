/**
 * The dock layout as plain JSON, so an app (or its backend) can store and restore it as is. A layout is a binary tree:
 * a split holds two nodes side by side ("row") or stacked ("column") with the first one's size in percent, and a
 * group is a tab group of pane ids with one active. Closed panes remember the group they left, so reopening one by id
 * puts it back where it was. Every function here is pure: it returns a new layout and never changes the one it gets.
 */

export type DockDirection = "row" | "column";

/** Where a pane docks against a group: beside it on one side, or into it as a tab. */
export type DockPosition = "left" | "right" | "top" | "bottom" | "center";

export interface DockGroupNode {
  readonly type: "group";
  readonly id: string;
  /** Pane ids in tab order. */
  readonly panes: readonly string[];
  /** The shown pane; default the first. */
  readonly active?: string;
}

export interface DockSplitNode {
  readonly type: "split";
  readonly id: string;
  readonly direction: DockDirection;
  /** The first child's size in percent. */
  readonly size: number;
  readonly children: readonly [DockNode, DockNode];
}

export type DockNode = DockGroupNode | DockSplitNode;

export interface ClosedPane {
  readonly pane: string;
  /** The group the pane was closed from. */
  readonly group: string;
}

export interface DockLayoutState {
  /** The tree, or null when every pane is closed. */
  readonly root: DockNode | null;
  /** Closed panes, most recently closed last. */
  readonly closed: readonly ClosedPane[];
}

/** A layout of the given tree with nothing closed. */
export function dockLayout(root: DockNode | null): DockLayoutState {
  return { root, closed: [] };
}

/** A tab group; its id defaults to "group-" plus its first pane. */
export function dockGroup(panes: readonly string[], id = `group-${panes[0] ?? "empty"}`, active?: string): DockGroupNode {
  return active === undefined ? { type: "group", id, panes } : { type: "group", id, panes, active };
}

/** A split of two nodes; its id defaults to "split-" plus both children's ids. */
export function dockSplit(direction: DockDirection, first: DockNode, second: DockNode, size = 50, id = `split-${first.id}-${second.id}`): DockSplitNode {
  return { type: "split", id, direction, size, children: [first, second] };
}

/** Every group in the tree, in reading order. */
export function dockGroups(node: DockNode | null): DockGroupNode[] {
  if (!node) return [];
  return node.type === "group" ? [node] : [...dockGroups(node.children[0]), ...dockGroups(node.children[1])];
}

/** Every pane id the tree shows, in reading order. */
export function openPanes(layout: DockLayoutState): string[] {
  return dockGroups(layout.root).flatMap((group) => group.panes);
}

/** The group showing `pane`, or undefined when it is closed or unknown. */
export function groupOfPane(layout: DockLayoutState, pane: string): DockGroupNode | undefined {
  return dockGroups(layout.root).find((group) => group.panes.includes(pane));
}

/** The pane a group shows: its active pane when it still holds it, else its first. */
export function activePane(group: DockGroupNode): string | undefined {
  return group.active !== undefined && group.panes.includes(group.active) ? group.active : group.panes[0];
}

function allIds(node: DockNode | null): string[] {
  if (!node) return [];
  return node.type === "group" ? [node.id] : [node.id, ...allIds(node.children[0]), ...allIds(node.children[1])];
}

function freshId(layout: DockLayoutState, base: string): string {
  const taken = new Set(allIds(layout.root));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** The tree with node `id` replaced by what `replace` returns (null removes it, and its split gives way to the sibling). */
function replaceNode(node: DockNode | null, id: string, replace: (node: DockNode) => DockNode | null): DockNode | null {
  if (!node) return null;
  if (node.id === id) return replace(node);
  if (node.type === "group") return node;
  const [a, b] = node.children;
  const first = replaceNode(a, id, replace);
  const second = replaceNode(b, id, replace);
  if (first === a && second === b) return node;
  if (!first) return second;
  if (!second) return first;
  return { ...node, children: [first, second] };
}

function withoutPane(layout: DockLayoutState, pane: string): DockLayoutState {
  const group = groupOfPane(layout, pane);
  if (!group) return layout;
  const panes = group.panes.filter((p) => p !== pane);
  const active = activePane(group) === pane ? panes[Math.max(0, group.panes.indexOf(pane) - 1)] : group.active;
  const root = replaceNode(layout.root, group.id, () => (panes.length ? dockGroup(panes, group.id, active) : null));
  return { ...layout, root };
}

/** Shows `pane` in group `groupId`. */
export function setActivePane(layout: DockLayoutState, groupId: string, pane: string): DockLayoutState {
  return {
    ...layout,
    root: replaceNode(layout.root, groupId, (node) => (node.type === "group" && node.panes.includes(pane) ? { ...node, active: pane } : node)),
  };
}

/** Sets a split's first-child size in percent. */
export function setSplitSize(layout: DockLayoutState, splitId: string, size: number): DockLayoutState {
  return { ...layout, root: replaceNode(layout.root, splitId, (node) => (node.type === "split" ? { ...node, size } : node)) };
}

/** Puts a group's tabs in the given order (ids it does not hold are ignored, ones missing keep their place at the end). */
export function reorderPanes(layout: DockLayoutState, groupId: string, order: readonly string[]): DockLayoutState {
  return {
    ...layout,
    root: replaceNode(layout.root, groupId, (node) => {
      if (node.type !== "group") return node;
      const panes = [...order.filter((p) => node.panes.includes(p)), ...node.panes.filter((p) => !order.includes(p))];
      return { ...node, panes };
    }),
  };
}

/** Closes `pane`, remembering its group; an emptied group leaves the tree and its split gives way to the sibling. */
export function closePane(layout: DockLayoutState, pane: string): DockLayoutState {
  const group = groupOfPane(layout, pane);
  if (!group) return layout;
  const next = withoutPane(layout, pane);
  return { ...next, closed: [...next.closed.filter((c) => c.pane !== pane), { pane, group: group.id }] };
}

/**
 * Shows a closed (or never shown) pane again, active: in `groupId` when given, else in the group it was closed from,
 * else in the first group, else as the only group. An open pane is just made active.
 */
export function reopenPane(layout: DockLayoutState, pane: string, groupId?: string): DockLayoutState {
  const open = groupOfPane(layout, pane);
  if (open) return setActivePane(layout, open.id, pane);
  const groups = dockGroups(layout.root);
  const remembered = layout.closed.find((c) => c.pane === pane)?.group;
  const target = groups.find((g) => g.id === groupId) ?? groups.find((g) => g.id === remembered) ?? groups[0];
  const closed = layout.closed.filter((c) => c.pane !== pane);
  if (!target) return { root: dockGroup([pane], freshId(layout, remembered ?? `group-${pane}`)), closed };
  return {
    closed,
    root: replaceNode(layout.root, target.id, (node) => (node.type === "group" ? { ...node, panes: [...node.panes, pane], active: pane } : node)),
  };
}

/**
 * Docks `pane` against group `targetId`: "center" adds it to that group as a tab (at `index`, default last), and a
 * side splits the group with a new group holding the pane on that side. A pane closed or not yet shown docks the
 * same way. Docking a group's only pane beside its own group changes nothing.
 */
export function movePane(layout: DockLayoutState, pane: string, targetId: string, position: DockPosition, index?: number): DockLayoutState {
  const source = groupOfPane(layout, pane);
  const target = dockGroups(layout.root).find((g) => g.id === targetId);
  if (!target) return layout;
  if (source?.id === target.id && (position !== "center" ? target.panes.length === 1 : index === undefined)) return layout;
  const next = source ? withoutPane(layout, pane) : { ...layout, closed: layout.closed.filter((c) => c.pane !== pane) };
  if (position === "center") {
    return {
      ...next,
      root: replaceNode(next.root, target.id, (node) => {
        if (node.type !== "group") return node;
        const panes = [...node.panes];
        panes.splice(index === undefined ? panes.length : Math.max(0, Math.min(index, panes.length)), 0, pane);
        return { ...node, panes, active: pane };
      }),
    };
  }
  const group = dockGroup([pane], freshId(next, `group-${pane}`));
  const before = position === "left" || position === "top";
  const direction: DockDirection = position === "left" || position === "right" ? "row" : "column";
  const splitId = freshId(next, `split-${group.id}`);
  return {
    ...next,
    root: replaceNode(next.root, target.id, (node) =>
      before ? dockSplit(direction, group, node, 50, splitId) : dockSplit(direction, node, group, 50, splitId),
    ),
  };
}

function isNode(value: unknown): value is DockNode {
  if (!value || typeof value !== "object") return false;
  const node = value as Record<string, unknown>;
  if (typeof node.id !== "string") return false;
  if (node.type === "group") return Array.isArray(node.panes) && node.panes.every((p) => typeof p === "string");
  return (
    node.type === "split" &&
    (node.direction === "row" || node.direction === "column") &&
    typeof node.size === "number" &&
    Array.isArray(node.children) &&
    node.children.length === 2 &&
    node.children.every(isNode)
  );
}

/** Whether `value` is a layout this model can show (as read back from storage or a backend). */
export function isDockLayout(value: unknown): value is DockLayoutState {
  if (!value || typeof value !== "object") return false;
  const layout = value as Record<string, unknown>;
  return (
    (layout.root === null || isNode(layout.root)) &&
    Array.isArray(layout.closed) &&
    layout.closed.every((c) => !!c && typeof (c as ClosedPane).pane === "string" && typeof (c as ClosedPane).group === "string")
  );
}

/**
 * A saved layout made to fit the panes the app has now: unreadable JSON falls back to `fallback`, panes the app no
 * longer has are dropped, and panes the saved layout has never seen open where `fallback` puts them (or in the first
 * group).
 */
export function restoreLayout(saved: unknown, fallback: DockLayoutState, panes: readonly string[]): DockLayoutState {
  if (!isDockLayout(saved)) return fallback;
  const known = new Set(panes);
  let layout: DockLayoutState = saved;
  for (const pane of openPanes(saved)) if (!known.has(pane)) layout = withoutPane(layout, pane);
  const seen = new Set([...openPanes(layout), ...layout.closed.map((c) => c.pane)]);
  layout = { ...layout, closed: layout.closed.filter((c) => known.has(c.pane)) };
  for (const pane of openPanes(fallback)) {
    if (known.has(pane) && !seen.has(pane)) layout = reopenPane(layout, pane, groupOfPane(fallback, pane)?.id);
  }
  return layout;
}
