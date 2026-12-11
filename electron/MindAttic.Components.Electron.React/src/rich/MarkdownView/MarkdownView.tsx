import { memo, useImperativeHandle, useMemo, useRef, useState, type ComponentPropsWithRef, type MouseEvent, type ReactNode, type Ref } from "react";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { platform } from "../../platform/usePlatform.js";
import { CodeBlock } from "./CodeBlock.js";
import { parseMarkdown, type MdNode } from "./parse.js";
import { MarkdownStream } from "./streaming.js";
import { useStickToBottom } from "./useStickToBottom.js";

export interface MarkdownViewProps extends Omit<ComponentPropsWithRef<"div">, "children"> {
  /**
   * The markdown. Raw HTML in it shows as text; nothing in it runs. When a new value extends the previous one, only
   * the added text is appended (so a growing string streams); any other value replaces the document.
   */
  readonly source?: string;
  /**
   * Called with a link's URL (http, https, mailto or one of linkSchemes; other links render as plain text) instead of
   * navigating.
   * Default opens it outside the app: window.open, which Main's navigation lock hands to the default browser.
   */
  readonly onLink?: (url: string) => void;
  /**
   * The app's own link schemes to keep, such as ["orchestrator"] (M.COMP-T659): their links reach onLink instead of
   * rendering as text. javascript, vbscript, data, file and blob are never kept.
   */
  readonly linkSchemes?: readonly string[];
  /** Receives append(), clear() and scrollToBottom() for streaming text in without a growing source prop. */
  readonly handle?: Ref<MarkdownViewHandle>;
  /**
   * Make the view its own scroll container (give it a height) that stays at the bottom as text streams in, until
   * the user scrolls up. For a parent that scrolls, use useStickToBottom on it instead.
   */
  readonly stickToBottom?: boolean;
}

export interface MarkdownViewHandle {
  /** Adds text to the end; only the last block re-renders. */
  append(chunk: string): void;
  /** Empties the document. */
  clear(): void;
  /** Scrolls to the end and sticks there again. */
  scrollToBottom(): void;
}

/** Opens `url` outside the app, through the ShellApi. */
export function openLinkExternally(url: string): void {
  platform().openExternal(url);
}

/**
 * GitHub-flavoured markdown (tables, task lists, links, fences) rendered as React elements, themed from the tokens.
 * The document is kept as top-level blocks: closed ones render once, streamed text re-renders only the last, and
 * fenced code is highlighted with a Copy button.
 */
export function MarkdownView({ source = "", onLink = openLinkExternally, linkSchemes, handle, stickToBottom = false, className, ref, ...rest }: MarkdownViewProps) {
  const [stream] = useState(() => new MarkdownStream());
  const [blocks, setBlocks] = useState(() => {
    stream.reset(source);
    return stream.blocks;
  });
  const seen = useRef(source);
  const root = useRef<HTMLDivElement>(null);
  const linkTarget = useRef(onLink);
  linkTarget.current = onLink;
  const [follow] = useState(() => (url: string) => linkTarget.current(url));

  if (source !== seen.current) {
    if (source.startsWith(seen.current) && seen.current === stream.text) stream.append(source.slice(seen.current.length));
    else stream.reset(source);
    seen.current = source;
    if (blocks !== stream.blocks) setBlocks(stream.blocks);
  }

  const scrollToBottom = useStickToBottom(root, blocks, stickToBottom);
  // A string, so a new array with the same schemes each render doesn't re-parse every block.
  const schemes = linkSchemes?.join(",") ?? "";
  useImperativeHandle(
    handle,
    () => ({
      append(chunk) {
        stream.append(chunk);
        seen.current = stream.text;
        setBlocks(stream.blocks);
      },
      clear() {
        stream.reset();
        seen.current = "";
        setBlocks(stream.blocks);
      },
      scrollToBottom,
    }),
    [stream, scrollToBottom],
  );

  return (
    <div {...rest} ref={mergeRefs(root, ref)} className={cx("ma-md", stickToBottom && "ma-md--scroll", className)}>
      {blocks.map((block) => (
        <Block key={block.id} text={block.text} env={stream.env} schemes={schemes} onLink={follow} />
      ))}
    </div>
  );
}

const Block = memo(function Block({ text, env, schemes, onLink }: { text: string; env: object; schemes: string; onLink: (url: string) => void }) {
  const nodes = useMemo(() => parseMarkdown(text, env, schemes ? schemes.split(",") : []), [text, env, schemes]);
  return <>{renderNodes(nodes, onLink, codeFence)}</>;
});

function codeFence(lang: string, text: string, key: number): ReactNode {
  return <CodeBlock key={key} lang={lang} code={text.endsWith("\n") ?text.slice(0, -1) : text} />;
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
