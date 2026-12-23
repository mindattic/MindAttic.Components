/**
 * @mindattic/electron-react/rich: the heavier controls (markdown, terminal, charts and the like), kept out of the core
 * entry so their libraries enter only the apps that import them. Their CSS is in "@mindattic/electron-react/styles.css".
 */
export {
  MarkdownView,
  openLinkExternally,
  renderNodes,
  type MarkdownViewProps,
  type MarkdownViewHandle,
  type FenceRenderer,
} from "./MarkdownView/MarkdownView.js";
export { parseMarkdown, safeHref, type MdNode, type MdTag, type MdAttrs } from "./MarkdownView/parse.js";
export { CodeBlock, type CodeBlockProps } from "./MarkdownView/CodeBlock.js";
export { MarkdownStream, type MarkdownBlock } from "./MarkdownView/streaming.js";
export { useStickToBottom } from "./MarkdownView/useStickToBottom.js";
export { Chart, describeChart, type ChartProps, type ChartSeries, type ChartType } from "./Charts/Chart.js";
export { readChartTheme, seriesColors, withAlpha, type ChartColor, type ChartTheme } from "./Charts/chartTheme.js";
export { Sparkline, type SparklineProps } from "./Charts/Sparkline.js";
export { useChartStream, type ChartStream, type ChartStreamOptions } from "./Charts/useChartStream.js";
export {
  breachedThreshold,
  countBreaches,
  drawThresholds,
  rangeWithThresholds,
  severityColors,
  type ChartThreshold,
  type ThresholdSeverity,
} from "./Charts/thresholds.js";
export { Terminal, type TerminalProps, type TerminalHandle, type TerminalSize } from "./Terminal/Terminal.js";
export { readTerminalTheme } from "./Terminal/xtermTheme.js";
export { LogView, type LogViewProps } from "./LogView/LogView.js";
export {
  logLevels,
  filterLogRows,
  matchesLogFilter,
  logSources,
  formatLogTime,
  formatLogRow,
  type LogLevel,
  type LogRow,
  type LogFilter,
} from "./LogView/filter.js";
export {
  useTerminalSession,
  type TerminalSessionOptions,
  type TerminalSessionBinding,
} from "./Terminal/useTerminalSession.js";
export { TerminalSession, type TerminalSessionSink } from "./Terminal/TerminalSession.js";
export { createLogStore, useLogRows, type LogStore, type LogStoreOptions } from "./LogView/logStore.js";
export { useLogStream, type LogStream, type LogStreamOptions } from "./LogView/useLogStream.js";
export { FollowTail, useFollowTail, type FollowTailProps, type FollowTailState } from "./LogView/FollowTail.js";
export {
  notificationSnapshot,
  subscribeNotifications,
  recordNotification,
  markNotificationRead,
  markAllNotificationsRead,
  clearNotifications,
  setDoNotDisturb,
  setNotificationLimit,
  type NotificationLevel,
  type NotificationAction,
  type NotificationEntry,
  type NotificationSnapshot,
  type StoredNotification,
} from "./NotificationCenter/notificationStore.js";
export { notify, type NotifyOptions } from "./NotificationCenter/notify.js";
export { useNotifications, type Notifications, type NotificationsOptions } from "./NotificationCenter/useNotifications.js";
export {
  useHostNotifications,
  type HostNotification,
  type HostNotificationAction,
  type HostNotificationsOptions,
} from "./NotificationCenter/useHostNotifications.js";
export { NotificationCenter, formatNotificationTime, type NotificationCenterProps } from "./NotificationCenter/NotificationCenter.js";
export { NotificationBell, type NotificationBellProps } from "./NotificationCenter/NotificationBell.js";
export { DockLayout, useDockLayout, type DockLayoutProps, type DockLayoutOptions, type DockLayoutController } from "./Dock/DockLayout.js";
export { DockGroup, paneName, type DockGroupProps, type DockPane } from "./Dock/DockGroup.js";
export { DropTargets, dockTargetLabel, type DropTargetsProps } from "./Dock/DropTargets.js";
export {
  DOCK_POSITIONS,
  isDockMoveKey,
  dockZoneAt,
  dockPositionsFor,
  isPaneDrag,
  useDockDrag,
  type DockMove,
  type DockDrag,
} from "./Dock/dragDock.js";
export {
  dockLayout,
  dockGroup,
  dockSplit,
  dockGroups,
  openPanes,
  groupOfPane,
  activePane,
  setActivePane,
  setSplitSize,
  reorderPanes,
  closePane,
  reopenPane,
  movePane,
  isDockLayout,
  restoreLayout,
  type DockDirection,
  type DockPosition,
  type DockGroupNode,
  type DockSplitNode,
  type DockNode,
  type ClosedPane,
  type DockLayoutState,
} from "./Dock/layoutModel.js";
export { DataGrid, type DataGridProps } from "./DataGrid/DataGrid.js";
export {
  cellValue,
  formatCell,
  compareCells,
  type DataGridColumn,
  type DataGridColumnType,
} from "./DataGrid/columns.js";
export {
  nextSort,
  matchesCellFilter,
  sortFilterRows,
  type DataGridSort,
  type DataGridFilters,
  type SortDirection,
} from "./DataGrid/sortFilter.js";
export { type DataGridCommit } from "./DataGrid/DataGrid.js";
export { useGridLayout, applyGridLayout, type GridLayout, type GridLayoutState } from "./DataGrid/useGridLayout.js";
export { moveColumn, columnDropIndex, useColumnReorder, type ColumnReorder } from "./DataGrid/columnReorder.js";
export { startColumnResize } from "./DataGrid/columnResize.js";
export { CellEditor, type CellEditorProps } from "./DataGrid/cellEditors.js";
export { PropertyGrid, type PropertyGridProps } from "./PropertyGrid/PropertyGrid.js";
export {
  resolveSchema,
  inferSchema,
  groupByCategory,
  matchesPropertySearch,
  humanizeKey,
  type PropertyDescriptor,
  type PropertyType,
  type ResolvedProperty,
  type PropertyCategory,
} from "./PropertyGrid/propertySchema.js";
export { VideoPlayer, type VideoPlayerProps, type VideoPlayerHandle, type VideoPlayerIds } from "./VideoPlayer/VideoPlayer.js";
export { formatClock, type PlaybackError } from "./VideoPlayer/playback.js";
export { TrimBar, type TrimBarProps } from "./TrimBar/TrimBar.js";
export {
  NO_TRIM,
  keptRange,
  moveTrimHandle,
  markTrim,
  formatTrimTime,
  describeTrim,
  type TrimRange,
  type TrimHandle,
} from "./TrimBar/trimRange.js";
