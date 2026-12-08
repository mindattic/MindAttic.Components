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
