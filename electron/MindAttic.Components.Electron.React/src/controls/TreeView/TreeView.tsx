import { useEffect, useId, useMemo, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { useControllableState } from "../../useControllableState.js";
import { listNavigation, optionId, useTypeahead, type ListOption } from "../../primitives/Listbox.js";
import { useVirtualRows } from "../../primitives/useVirtualRows.js";
import { useSelection, type SelectionMode } from "../../primitives/selection.js";
import { useRowDrag, type ItemsDrop } from "../../primitives/dragDrop.js";

/** Segoe Fluent Icons chevron right glyph. */
const CHEVRON = "";
/** Segoe Fluent Icons check mark glyph. */
const CHECK = "";

export interface TreeNode<T = unknown> {
  readonly key: string;
  /** A stable DOM id for the node's row, e.g. a ported WPF AutomationId. Default one derived from the row index. */
  readonly id?: string;
  /** The row's text, matched by typeahead. */
  readonly label: string;
  /** A group has children (even an empty array): it expands and collapses. A node without is a leaf. */
  readonly children?: readonly TreeNode<T>[];
  /**
   * Rows that belong to this node and stay under its row whether it's open or not, before its children, at its children's
   * level and inside its band and tint (a person's chart and controls under their name).
   */
  readonly lead?: readonly TreeNode<T>[];
  /** False: this group's row draws no chevron, since something in its lead rows opens and closes it. Default true. */
  readonly chevron?: boolean;
  /** An icon glyph or element before the label. */
  readonly icon?: ReactNode;
  /** A rule between rows: never selected, checked, focused or highlighted, and skipped by the keyboard. */
  readonly divider?: boolean;
  readonly disabled?: boolean;
  /**
   * A colour band (any CSS colour): a thin stripe left of this node's chevron, down its row and every visible row of its
   * subtree, so it runs the node's whole open height (the old WPF dashboard's login stripe). A descendant's own band
   * draws instead inside its subtree. Its first and last rows stop a little short, so sibling bands read as blocks.
   */
  readonly band?: string;
  /**
   * A background tint (any CSS colour, usually translucent) on this node's row and every visible row of its subtree, so
   * the subtree reads as one panel (the old WPF dashboard's machine pane). Hover and selection still show over it. A
   * descendant's own tint wins inside its subtree.
   */
  readonly tint?: string;
  /** The source item, for the host's own use. */
  readonly data?: T;
}

export interface TreeRowState {
  readonly level: number;
  readonly group: boolean;
  readonly expanded: boolean;
  readonly selected: boolean;
  readonly active: boolean;
  readonly checked: boolean | "mixed";
}

export interface TreeViewProps<T> extends Omit<ComponentPropsWithRef<"div">, "children" | "onDrop"> {
  readonly nodes: readonly TreeNode<T>[];
  readonly expandedKeys?: ReadonlySet<string>;
  readonly defaultExpandedKeys?: ReadonlySet<string>;
  readonly onExpandedChange?: (keys: ReadonlySet<string>) => void;
  /** Default "single". */
  readonly selectionMode?: SelectionMode;
  /** Only leaves select; a click or Enter on a group expands or collapses it (MaTree). Default true. */
  readonly leavesOnly?: boolean;
  readonly selectedKeys?: ReadonlySet<string>;
  readonly defaultSelectedKeys?: ReadonlySet<string>;
  readonly onSelectionChange?: (keys: ReadonlySet<string>) => void;
  /**
   * The row to bring into view: the tree scrolls to it (only as far as needed) when the key changes and when its row
   * first appears, such as after its ancestors expand. Focus and the active row stay where they are.
   */
  readonly revealKey?: string;
  /** A check box on every leaf (MaTree.ShowCheckBoxes); a group's box shows and sets all its leaves. */
  readonly checkboxes?: boolean;
  /**
   * With checkboxes, whether groups get a box too. Default true. False puts boxes on leaves only: a group shows none
   * and has no checked state, and Space on it expands or collapses it.
   */
  readonly groupCheckboxes?: boolean;
  readonly checkedKeys?: ReadonlySet<string>;
  readonly defaultCheckedKeys?: ReadonlySet<string>;
  readonly onCheckedChange?: (keys: ReadonlySet<string>) => void;
  /** Enter or a double click on a leaf. */
  readonly onActivate?: (node: TreeNode<T>) => void;
  /** The row's content after the chevron and check box. Default the icon and label. */
  readonly renderNode?: (node: TreeNode<T>, state: TreeRowState) => ReactNode;
  /** Default 28. */
  readonly rowHeight?: number;
  /** Px per level. Default 16. */
  readonly indent?: number;
  /** A node band's width in px. Default 3. */
  readonly bandWidth?: number;
  /** Nodes can be dragged (the selection when the node is in it); they carry ITEMS_DRAG_TYPE. */
  readonly draggableNodes?: boolean;
  /** Px the pointer must move with the button held before a press on a node becomes a drag; less is a click. Default 8. */
  readonly dragThreshold?: number;
  /** Turns rows into drop targets: before or after a node, or inside a group. */
  readonly onNodesDrop?: (drop: ItemsDrop<string>) => void;
  /** The tree's accessible name. */
  readonly label?: string;
  readonly emptyText?: ReactNode;
}

/** The band a row draws: its colour, the level of the node that owns it and that node's key. */
interface RowBand {
  readonly colour: string;
  readonly level: number;
  readonly owner: string;
}

interface FlatRow<T> {
  readonly node: TreeNode<T>;
  readonly level: number;
  readonly parent: string | undefined;
  readonly setSize: number;
  readonly posInSet: number;
  readonly band: RowBand | undefined;
  readonly tint: string | undefined;
}

const EMPTY: ReadonlySet<never> = new Set();

function flatten<T>(
  nodes: readonly TreeNode<T>[],
  expanded: ReadonlySet<string>,
  out: FlatRow<T>[] = [],
  level = 1,
  parent?: string,
  inherited: { band?: RowBand; tint?: string } = {},
): FlatRow<T>[] {
  const real = nodes.filter((node) => !node.divider);
  let pos = 0;
  for (const node of nodes) {
    const band = node.band ? { colour: node.band, level, owner: node.key } : inherited.band;
    const tint = node.tint ?? inherited.tint;
    out.push({ node, level, parent, setSize: real.length, posInSet: node.divider ? 0 : ++pos, band, tint });
    if (node.lead) flatten(node.lead, expanded, out, level + 1, node.key, { band, tint });
    if (node.children && expanded.has(node.key)) flatten(node.children, expanded, out, level + 1, node.key, { band, tint });
  }
  return out;
}

/** Each band owner's last visible row index, so its band stops a little short there. */
function bandEnds<T>(rows: readonly FlatRow<T>[]): Map<string, number> {
  const ends = new Map<string, number>();
  rows.forEach((row, index) => {
    if (row.band) ends.set(row.band.owner, index);
  });
  return ends;
}

/** Every leaf key under `node` (itself when it is a leaf); dividers have none. */
export function leafKeys<T>(node: TreeNode<T>): string[] {
  if (node.divider) return [];
  if (!node.children) return [node.key];
  return node.children.flatMap((child) => leafKeys(child));
}

/**
 * Builds a tree from delimited paths (MaTreeNode.GroupByDelimiter): "Mods.GTFO.EZ" nests three levels, and a path
 * with no delimiter is a top-level leaf. Groups come before leaves, each sorted by label; a group's key is its path
 * prefix (with a trailing delimiter when that prefix is also a leaf's path), a leaf's key its full path and its data the item.
 */
export function treeFromPaths<T = string>(items: readonly T[], pathOf: (item: T) => string = String, delimiter = "."): TreeNode<T>[] {
  interface Draft {
    readonly groups: Map<string, Draft>;
    readonly leaves: TreeNode<T>[];
  }
  const root: Draft = { groups: new Map(), leaves: [] };
  for (const item of items) {
    const path = pathOf(item);
    const parts = path.split(delimiter);
    let draft = root;
    for (const part of parts.slice(0, -1)) {
      let next = draft.groups.get(part);
      if (!next) draft.groups.set(part, (next = { groups: new Map(), leaves: [] }));
      draft = next;
    }
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- split always returns at least one part.
    draft.leaves.push({ key: path, label: parts.at(-1)!, data: item });
  }
  // A group whose path is also a leaf's ("Prose" beside "Prose.Editor") is keyed with a trailing delimiter ("Prose."),
  // so the two never share a key; every other group keeps its path as its key (M.COMP-T694).
  const leafPaths = new Set(items.map(pathOf));
  const build = (draft: Draft, prefix: string): TreeNode<T>[] => [
    ...[...draft.groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, child]) => {
        const path = prefix ? `${prefix}${delimiter}${name}` : name;
        const key = leafPaths.has(path) ? `${path}${delimiter}` : path;
        return { key, label: name, children: build(child, path) };
      }),
    ...draft.leaves.sort((a, b) => a.label.localeCompare(b.label)),
  ];
  return build(root, "");
}

/**
 * A virtualized tree (role=tree, aria-activedescendant) with MaTree parity: groups expand and collapse, only leaves
 * select (unless leavesOnly is off), leaves can carry check boxes and dividers split rows. Keyboard per the APG tree:
 * Up/Down, Home/End, PageUp/PageDown and typeahead move; Right expands or enters a group, Left collapses or goes to
 * the parent; Enter activates; Space selects or checks; Shift and Ctrl multi-select. Nodes drag and drop before,
 * after or into groups with a drop indicator. Give it a height (it scrolls itself).
 */
export function TreeView<T>({
  nodes,
  expandedKeys,
  defaultExpandedKeys,
  onExpandedChange,
  selectionMode = "single",
  leavesOnly = true,
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  revealKey,
  checkboxes = false,
  groupCheckboxes = true,
  checkedKeys,
  defaultCheckedKeys,
  onCheckedChange,
  onActivate,
  renderNode,
  rowHeight = 28,
  indent = 16,
  bandWidth = 3,
  draggableNodes = false,
  dragThreshold,
  onNodesDrop,
  label,
  emptyText = "No items",
  className,
  ref,
  onKeyDown,
  ...rest
}: TreeViewProps<T>) {
  const id = useId();
  const scroller = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useControllableState<ReadonlySet<string>>(expandedKeys, defaultExpandedKeys ?? EMPTY, onExpandedChange);
  const [checked, setChecked] = useControllableState<ReadonlySet<string>>(checkedKeys, defaultCheckedKeys ?? EMPTY, onCheckedChange);
  const rows = useMemo(() => flatten(nodes, expanded), [nodes, expanded]);
  const ends = useMemo(() => bandEnds(rows), [rows]);
  const isGroup = (node: TreeNode<T>) => node.children !== undefined;
  /** Whether this row has a check box: every row with checkboxes, or leaves only when groupCheckboxes is false. */
  const boxed = (node: TreeNode<T>) => checkboxes && (groupCheckboxes || !isGroup(node));
  const selectable = (node: TreeNode<T>) => !node.divider && !node.disabled && selectionMode !== "none" && (!leavesOnly || !isGroup(node));
  const options = useMemo<ListOption[]>(
    () => rows.map(({ node }) => ({ value: node.key, id: node.id, label: node.label, disabled: node.divider === true || node.disabled === true })),
    [rows],
  );
  const selectableKeys = useMemo(
    () =>
      rows
        .filter(({ node }) => !node.divider && !node.disabled && selectionMode !== "none" && (!leavesOnly || node.children === undefined))
        .map(({ node }) => node.key),
    [rows, selectionMode, leavesOnly],
  );
  const selection = useSelection({ keys: selectableKeys, mode: selectionMode, selectedKeys, defaultSelectedKeys, onSelectionChange });
  const [activeKey, setActiveKey] = useState<string | undefined>(undefined);
  const virtual = useVirtualRows({ count: rows.length, scrollRef: scroller, rowHeight });
  const typeahead = useTypeahead(options);
  const drag = useRowDrag<string>({
    enabled: draggableNodes,
    threshold: dragThreshold,
    keysFor: (key) => (selection.isSelected(key) ? [...selection.selectedKeys] : [key]),
    canDropInside: (key) => rows.some(({ node }) => node.key === key && isGroup(node)),
    onDrop: onNodesDrop,
    scrollRef: scroller,
  });

  const activeIndex = activeKey === undefined ? -1 : rows.findIndex(({ node }) => node.key === activeKey);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- an active key whose row is gone (collapsed or removed) is dropped once, after the rows change.
    if (activeKey !== undefined && activeIndex < 0) setActiveKey(undefined);
  }, [activeKey, activeIndex]);

  const revealIndex = revealKey === undefined ? -1 : rows.findIndex(({ node }) => node.key === revealKey);
  const revealed = useRef<string | undefined>(undefined);
  const { scrollToIndex } = virtual;

  useEffect(() => {
    if (revealIndex < 0) {
      if (revealKey === undefined) revealed.current = undefined;
      return;
    }
    if (revealed.current === revealKey) return;
    revealed.current = revealKey;
    scrollToIndex(revealIndex);
  }, [revealKey, revealIndex, scrollToIndex]);

  const checkState = (node: TreeNode<T>): boolean | "mixed" => {
    const leaves = leafKeys(node);
    const on = leaves.filter((key) => checked.has(key)).length;
    return on === 0 ? false : on === leaves.length ? true : "mixed";
  };

  const toggleChecked = (node: TreeNode<T>) => {
    if (node.disabled || node.divider) return;
    const leaves = leafKeys(node);
    const next = new Set(checked);
    const on = checkState(node) !== true;
    for (const key of leaves) {
      if (on) next.add(key);
      else next.delete(key);
    }
    setChecked(next);
  };

  const setGroupExpanded = (key: string, open: boolean) => {
    if (expanded.has(key) === open) return;
    const next = new Set(expanded);
    if (open) next.add(key);
    else next.delete(key);
    setExpanded(next);
  };

  const focusRow = (index: number) => {
    const row = rows[index];
    if (!row) return;
    setActiveKey(row.node.key);
    virtual.scrollToIndex(index);
  };

  const selectNode = (node: TreeNode<T>, modifiers: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    if (!selectable(node)) return;
    const multiple = selectionMode === "multiple";
    selection.select(node.key, { toggle: multiple && (modifiers.ctrlKey || modifiers.metaKey), range: multiple && modifiers.shiftKey });
  };

  const moveTo = (index: number, event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    focusRow(index);
    const node = rows[index]?.node;
    if (!node || event.ctrlKey || event.metaKey) return;
    if (event.shiftKey && selectionMode === "multiple") selectNode(node, { shiftKey: true, ctrlKey: false, metaKey: false });
    else if (selectionMode === "single" && selectable(node)) selection.select(node.key);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || rows.length === 0) return;
    const from = activeIndex;
    const row = rows[from];
    const node = row?.node;
    const ctrl = event.ctrlKey || event.metaKey;
    const nav = listNavigation(options, from, event.key, virtual.pageSize);
    if (nav !== undefined) {
      event.preventDefault();
      moveTo(nav, event);
      return;
    }
    if (!row || !node) {
      if (event.key.length === 1 || event.key === "ArrowRight" || event.key === "ArrowLeft") focusRow(listNavigation(options, -1, "Home") ?? 0);
      return;
    }
    switch (event.key) {
      case "ArrowRight":
        event.preventDefault();
        if (isGroup(node) && !node.disabled) {
          if (!expanded.has(node.key)) setGroupExpanded(node.key, true);
          else if (rows[from + 1]?.parent === node.key) focusRow(listNavigation(options, from, "ArrowDown") ?? from);
        }
        return;
      case "ArrowLeft": {
        event.preventDefault();
        if (isGroup(node) && expanded.has(node.key)) setGroupExpanded(node.key, false);
        else if (row.parent !== undefined) focusRow(rows.findIndex(({ node: n }) => n.key === row.parent));
        return;
      }
      case "Enter":
        event.preventDefault();
        if (node.disabled) return;
        if (isGroup(node) && !selectable(node)) setGroupExpanded(node.key, !expanded.has(node.key));
        else {
          selectNode(node, { shiftKey: false, ctrlKey: false, metaKey: false });
          onActivate?.(node);
        }
        return;
      case " ":
        event.preventDefault();
        if (node.disabled) return;
        if (boxed(node)) toggleChecked(node);
        else if (selectable(node)) selectNode(node, event);
        else if (isGroup(node)) setGroupExpanded(node.key, !expanded.has(node.key));
        return;
      case "a":
      case "A":
        if (ctrl && selectionMode === "multiple") {
          event.preventDefault();
          selection.selectAll();
          return;
        }
        break;
    }
    if (!ctrl && !event.altKey) {
      const match = typeahead(event.key, from);
      if (match !== undefined) {
        event.preventDefault();
        moveTo(match, { shiftKey: false, ctrlKey: false, metaKey: false });
      }
    }
  };

  const onRowClick = (event: MouseEvent<HTMLElement>, index: number) => {
    const node = rows[index]?.node;
    if (!node || node.divider || node.disabled) return;
    setActiveKey(node.key);
    if (isGroup(node) && !selectable(node)) setGroupExpanded(node.key, !expanded.has(node.key));
    else {
      if (checkboxes && !isGroup(node)) toggleChecked(node);
      selectNode(node, event);
    }
  };

  return (
    <div
      {...rest}
      ref={mergeRefs(scroller, ref)}
      role="tree"
      aria-label={label}
      aria-multiselectable={selectionMode === "multiple" || undefined}
      aria-activedescendant={activeIndex >= 0 ? optionId(id, activeIndex, rows[activeIndex]?.node.id) : undefined}
      tabIndex={0}
      className={cx("ma-treeview", className)}
      onKeyDown={handleKeyDown}
      onFocus={() => {
        if (activeIndex >= 0 || rows.length === 0) return;
        const first = rows.findIndex(({ node }) => selection.isSelected(node.key));
        focusRow(first >= 0 ? first : (listNavigation(options, -1, "Home") ?? 0));
      }}
    >
      {rows.length === 0 ? (
        <div className="ma-treeview__empty">{emptyText}</div>
      ) : (
        <div className="ma-treeview__content" style={{ height: virtual.totalHeight }}>
          {virtual.rows.map(({ index, start, size }) => {
            const row = rows[index];
            if (!row) return null;
            const { node } = row;
            const position = { transform: `translateY(${String(start)}px)`, height: size };
            if (node.divider) {
              return <div key={node.key} role="none" className="ma-treeview__divider" style={position} />;
            }
            const group = isGroup(node);
            const state: TreeRowState = {
              level: row.level,
              group,
              expanded: group && expanded.has(node.key),
              selected: selection.isSelected(node.key),
              active: index === activeIndex,
              checked: boxed(node) ? checkState(node) : false,
            };
            const target = drag.dropTarget?.key === node.key ? drag.dropTarget.position : undefined;
            const rowDrag = drag.getRowProps(node.key);
            return (
              <div
                key={node.key}
                {...rowDrag}
                id={optionId(id, index, node.id)}
                role="treeitem"
                aria-level={row.level}
                aria-setsize={row.setSize}
                aria-posinset={row.posInSet}
                aria-expanded={group ? state.expanded : undefined}
                aria-selected={selectable(node) ? state.selected : undefined}
                aria-checked={boxed(node) ? state.checked : undefined}
                // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- false must drop the attribute, not render aria-disabled="false".
                aria-disabled={node.disabled || undefined}
                className={cx(
                  "ma-treeview__row",
                  group && "ma-treeview__row--group",
                  state.selected && "ma-treeview__row--selected",
                  state.active && "ma-treeview__row--active",
                  node.disabled && "ma-treeview__row--disabled",
                  drag.dragging?.includes(node.key) && "ma-treeview__row--dragging",
                  row.tint !== undefined && "ma-treeview__row--tinted",
                  target && `ma-drop-${target}`,
                )}
                style={{
                  ...position,
                  paddingLeft: `calc(var(--ma-space-2) + ${String((row.level - 1) * indent)}px)`,
                  ...(row.tint !== undefined ? { ["--ma-treeview-tint" as string]: row.tint } : {}),
                }}
                onPointerDown={(event) => {
                  if (event.shiftKey) event.preventDefault();
                  rowDrag.onPointerDown(event);
                }}
                onClick={(event) => { onRowClick(event, index); }}
                onDoubleClick={() => !group && !node.disabled && onActivate?.(node)}
              >
                {row.band && (
                  <span
                    className={cx(
                      "ma-treeview__band",
                      row.band.owner === node.key && "ma-treeview__band--first",
                      ends.get(row.band.owner) === index && "ma-treeview__band--last",
                    )}
                    aria-hidden="true"
                    style={{
                      background: row.band.colour,
                      width: bandWidth,
                      left: `calc(var(--ma-space-2) + ${String((row.band.level - 1) * indent - bandWidth - 3)}px)`,
                    }}
                  />
                )}
                <span
                  className={cx(
                    "ma-treeview__chevron ma-icon",
                    state.expanded && "ma-treeview__chevron--open",
                    node.chevron === false && "ma-treeview__chevron--none",
                  )}
                  aria-hidden="true"
                  onClick={(event) => {
                    if (!group || node.disabled || node.chevron === false) return;
                    event.stopPropagation();
                    setActiveKey(node.key);
                    setGroupExpanded(node.key, !state.expanded);
                  }}
                >
                  {group ? CHEVRON : null}
                </span>
                {boxed(node) && (
                  <span
                    className={cx("ma-treeview__check ma-icon", state.checked === true && "ma-treeview__check--on", state.checked === "mixed" && "ma-treeview__check--mixed")}
                    aria-hidden="true"
                    onClick={(event) => {
                      if (node.disabled) return;
                      event.stopPropagation();
                      setActiveKey(node.key);
                      toggleChecked(node);
                    }}
                  >
                    {state.checked === true ? CHECK : null}
                  </span>
                )}
                {renderNode ? (
                  renderNode(node, state)
                ) : (
                  <>
                    {node.icon !== undefined && node.icon !== null && (
                      <span className="ma-treeview__icon ma-icon" aria-hidden="true">
                        {node.icon}
                      </span>
                    )}
                    <span className="ma-treeview__label">{node.label}</span>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
