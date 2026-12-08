import { useMemo, type ComponentPropsWithRef, type MouseEvent, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { parseMarkdown, type MdNode } from "./parse.js";

export interface MarkdownViewProps extends Omit<ComponentPropsWithRef<"div">, "children"> {
  /** The markdown. Raw HTML in it shows as text; nothing in it runs. */
  readonly source: string;
  /**
   * Called with a link's URL (http, https or mailto only; other links render as plain text) instead of navigating.
   * Default opens it outside the app: window.open, which Main's navigation lock hands to the default browser.
   */
  readonly onLink?: (url: string) => void;
}

/** Opens `url` outside the app. */
export function openLinkExternally(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}

/** GitHub-flavoured markdown (tables, task lists, links, fences) rendered as React elements, themed from the tokens. */
export function MarkdownView({ source, onLink = openLinkExternally, className, ...rest }: MarkdownViewProps) {
  const nodes = useMemo(() => parseMarkdown(source), [source]);
  return (
    <div {...rest} className={cx("ma-md", className)}>
      {renderNodes(nodes, onLink)}
    </div>
  );
}

/** Renders the parsed tree; `renderFence` draws code blocks (a plain pre by default). */
export function renderNodes(nodes: readonly MdNode[], onLink: (url: string) => void, renderFence: FenceRenderer = plainFence): ReactNode[] {
  return nodes.map((node, index) => renderNode(node, index, onLink, renderFence));
}

export type FenceRenderer = (lang: string, text: string, key: number) => ReactNode;

function plainFence(lang: string, text: string, key: number): ReactNode {
  return (
    <pre key={key} className="ma-md__pre">
      <code className="ma-md__code" data-lang={lang || undefined}>
        {text}
      </code>
    </pre>
  );
}

function renderNode(node: MdNode, key: number, onLink: (url: string) => void, renderFence: FenceRenderer): ReactNode {
  switch (node.kind) {
    case "text":
      return node.text;
    case "code":
      return (
        <code key={key} className="ma-md__inline-code">
          {node.text}
        </code>
      );
    case "fence":
      return renderFence(node.lang, node.text, key);
    case "image":
      return <img key={key} className="ma-md__img" src={node.src} alt={node.alt} title={node.title} referrerPolicy="no-referrer" />;
    case "break":
      return <br key={key} />;
    case "rule":
      return <hr key={key} className="ma-md__rule" />;
    case "element":
      break;
  }
  const children = renderNodes(node.children, onLink, renderFence);
  const { tag, attrs } = node;
  switch (tag) {
    case "tight":
      return <span key={key}>{children}</span>;
    case "a": {
      const href = attrs.href!;
      const follow = (event: MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        onLink(href);
      };
      return (
        <a key={key} className="ma-md__link" href={href} title={attrs.title} rel="noopener noreferrer" onClick={follow}>
          {children}
        </a>
      );
    }
    case "li":
      if (attrs.task === undefined) return <li key={key}>{children}</li>;
      return (
        <li key={key} className="ma-md__task">
          <input type="checkbox" className="ma-md__check" checked={attrs.task} readOnly disabled aria-label={attrs.task ? "Done" : "Not done"} />
          {children}
        </li>
      );
    case "ol":
      return (
        <ol key={key} start={attrs.start}>
          {children}
        </ol>
      );
    case "table":
      return (
        <div key={key} className="ma-md__table-wrap">
          <table className="ma-md__table">{children}</table>
        </div>
      );
    case "th":
    case "td": {
      const Cell = tag;
      return (
        <Cell key={key} style={attrs.align ? { textAlign: attrs.align } : undefined}>
          {children}
        </Cell>
      );
    }
    default: {
      const Tag = tag;
      return <Tag key={key}>{children}</Tag>;
    }
  }
}
