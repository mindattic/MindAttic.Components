/**
 * @mindattic/electron-react/rich: the heavier controls (markdown, terminal, charts and the like), kept out of the core
 * entry so their libraries enter only the apps that import them. Their CSS is in "@mindattic/electron-react/styles.css".
 */
export {
  MarkdownView,
  openLinkExternally,
  renderNodes,
  type MarkdownViewProps,
  type FenceRenderer,
} from "./MarkdownView/MarkdownView.js";
export { parseMarkdown, safeHref, type MdNode, type MdTag, type MdAttrs } from "./MarkdownView/parse.js";
export { Chart, describeChart, type ChartProps, type ChartSeries, type ChartType } from "./Charts/Chart.js";
export { readChartTheme, seriesColors, withAlpha, type ChartColor, type ChartTheme } from "./Charts/chartTheme.js";
