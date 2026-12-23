import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "../../controls/Button/Button.js";
import { copyText } from "../../services/copyText.js";
import { highlight, isLanguageLoaded, languageName, loadLanguage, type HighlightNode } from "./highlight.js";

export interface CodeBlockProps {
  /** The fence's language (an alias such as ts or ps1 is fine); unknown or empty shows plain code. */
  readonly lang?: string;
  readonly code: string;
}

/** A fenced code block: highlighted in token colours once its language has loaded, with a Copy button. */
export const CodeBlock = memo(function CodeBlock({ lang = "", code }: CodeBlockProps) {
  const name = languageName(lang);
  const [loaded, setLoaded] = useState(() => name !== undefined && isLanguageLoaded(name));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (name === undefined) return;
    if (isLanguageLoaded(name)) return setLoaded(true);
    let live = true;
    void loadLanguage(name).then((ok) => live && setLoaded(ok));
    return () => {
      live = false;
    };
  }, [name]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const body = useMemo(() => (name !== undefined && loaded ? render(highlight(code, name)) : code), [code, name, loaded]);
  const copy = () => {
    void copyText(code).then(setCopied);
  };

  return (
    <div className="ma-md__codeblock">
      <div className="ma-md__codebar">
        <span className="ma-md__lang">{lang}</span>
        <Button size="sm" variant="tool" className="ma-md__copy" label={copied ? "Copied" : "Copy"} onClick={copy} />
      </div>
      <pre className="ma-md__pre">
        <code className="ma-md__code hljs" data-lang={name}>
          {body}
        </code>
      </pre>
    </div>
  );
});

function render(nodes: readonly HighlightNode[]): ReactNode[] {
  return nodes.map((node, index) =>
    typeof node === "string" ? (
      node
    ) : (
      <span key={index} className={node.className}>
        {render(node.children)}
      </span>
    ),
  );
}
