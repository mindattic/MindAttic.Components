import { CodeBlock } from "@mindattic/electron-react/rich";

export interface SnippetProps {
  /** The usage code, shown highlighted with a Copy button. */
  readonly code: string;
  /** Default "tsx". */
  readonly lang?: string;
}

/** Copyable usage code beside a control: the kit's own CodeBlock. */
export function Snippet({ code, lang = "tsx" }: SnippetProps) {
  return (
    <div className="gallery-snippet">
      <CodeBlock lang={lang} code={code.trim()} />
    </div>
  );
}
