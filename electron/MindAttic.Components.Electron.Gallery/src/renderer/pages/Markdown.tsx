import { Badge, Button } from "@mindattic/electron-react";
import { MarkdownView, type MarkdownViewHandle } from "@mindattic/electron-react/rich";
import { useRef, useState } from "react";
import { ControlPage, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";
import { useHostCall, useHostEvent } from "../host";

const staticDocument = `### Release notes

1. **Faster grids**: 100,000 rows scroll at 60 fps.
2. *Docking* layouts are saved per window.

Run \`npm run build\` and see [the docs](https://mindattic.com).

\`\`\`json
{ "theme": "dark", "density": "compact" }
\`\`\`
`;

function StreamedAnswer() {
  const view = useRef<MarkdownViewHandle>(null);
  const answer = useHostCall("demo.answer");
  const current = useRef<string>(undefined);
  const [streaming, setStreaming] = useState(false);

  useHostEvent("answer.chunk", ({ answerId, text, done }) => {
    if (!streaming) return;
    current.current ??= answerId;
    if (answerId !== current.current) return;
    view.current?.append(text);
    if (done) setStreaming(false);
  });

  const ask = async () => {
    view.current?.clear();
    current.current = undefined;
    setStreaming(true);
    const started = await answer.call({ question: "How does streaming work?" });
    if (started) current.current = started.answerId;
    else setStreaming(false);
  };

  return (
    <div className="gallery-stack">
      <div className="gallery-row">
        <Button variant="primary" busy={streaming} onClick={() => void ask()}>
          Stream an answer
        </Button>
        {streaming && <Badge kind="busy">streaming</Badge>}
      </div>
      <MarkdownView handle={view} stickToBottom className="gallery-markdown" />
    </div>
  );
}

const states: readonly ControlState[] = [
  {
    name: "streaming",
    note: "Chunks from the demo backend's answer.chunk events",
    render: () => <StreamedAnswer />,
    snippet: `const view = useRef<MarkdownViewHandle>(null);
useHostEvent("answer.chunk", ({ text }) => view.current?.append(text));
<MarkdownView handle={view} stickToBottom />`,
  },
  {
    name: "static",
    render: () => <MarkdownView source={staticDocument} />,
    snippet: `<MarkdownView source={markdown} />`,
  },
  {
    name: "empty",
    render: () => <MarkdownView source="" className="gallery-markdown gallery-markdown--short" />,
    snippet: `<MarkdownView source="" />`,
  },
];

const page: ControlPageProps = {
  title: "MarkdownView",
  description:
    "Safe markdown: raw HTML shows as text, links open outside the app, and code blocks are highlighted with a Copy button. A growing source or append() streams it.",
  sections: [
    { id: "markdown-view", title: "MarkdownView", content: <StateMatrix states={states} minCellWidth="26rem" /> },
  ],
};

export default function MarkdownPage() {
  return <ControlPage {...page} />;
}
