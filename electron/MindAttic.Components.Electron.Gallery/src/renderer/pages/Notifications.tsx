import { Button, Chip, toast, type ToastKind } from "@mindattic/electron-react";
import {
  LogView,
  NotificationBell,
  NotificationCenter,
  notify,
  logLevels,
  useHostNotifications,
  useLogStream,
  type LogLevel,
  type LogRow,
} from "@mindattic/electron-react/rich";
import { useState } from "react";
import { ControlPage, Snippet, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";
import { useHostCall } from "../host";
import type { EventOf } from "@mindattic/electron-bridge/contract";
import type contract from "../../../contract";

const levels: readonly ToastKind[] = ["info", "success", "warning", "error"];

const notifyStates: readonly ControlState[] = levels.map((level) => ({
  name: level,
  note: "Toasts and is kept in the history",
  render: () => (
    <Button
      onClick={() => {
        notify({
          level,
          title: `Gallery ${level}`,
          message: `A ${level} notification from the page.`,
          source: "Gallery",
        });
      }}
    >
      notify {level}
    </Button>
  ),
  snippet: `notify({ level: "${level}", title: "Build", message: "Build 214 finished.", source: "CI" });`,
}));

function BackendNotices() {
  useHostNotifications("toast", {
    source: "Demo backend",
    onAction: (action) => {
      toast(`Action ${action.label} (${action.command ?? "no command"})`);
    },
  });
  const send = useHostCall("demo.notify");
  return (
    <div className="gallery-stack">
      <div className="gallery-row">
        {levels.map((level) => (
          <Button key={level} onClick={() => void send.call({ level })}>
            Backend {level}
          </Button>
        ))}
      </div>
      <Snippet code={`useHostNotifications("toast", { onAction: (action) => run(action.command) });`} />
    </div>
  );
}

type LogEvent = EventOf<typeof contract, "log">;

let nextLogId = 0;

function LiveLog() {
  const stream = useLogStream<LogRow, LogEvent>({
    event: "log",
    map: ({ level, source, message, time }) => ({ id: ++nextLogId, level, source, message, time }),
    maxRows: 5000,
  });
  const [shown, setShown] = useState<ReadonlySet<LogLevel>>(new Set(logLevels));
  const [following, setFollowing] = useState(true);
  return (
    <div className="gallery-stack">
      <div className="gallery-row" role="group" aria-label="Levels">
        {logLevels.map((level) => (
          <Chip
            key={level}
            selectable
            selected={shown.has(level)}
            onSelectedChange={(on) => {
              setShown((was) => {
                const next = new Set(was);
                if (on) next.add(level);
                else next.delete(level);
                return next;
              });
            }}
          >
            {level}
          </Chip>
        ))}
        <Button size="sm" onClick={stream.clear}>
          Clear
        </Button>
        <span>{following ? "Following" : "Paused: scroll to the end to follow"}</span>
      </div>
      <div className="gallery-scroll-box">
        <LogView
          label="Demo backend log"
          rows={stream.rows}
          filter={{ levels: shown }}
          followTail
          onFollowChange={setFollowing}
          emptyText="No log rows yet"
        />
      </div>
    </div>
  );
}

const centerStates: readonly ControlState[] = [
  {
    name: "bell",
    note: "Counts unread; opens the center",
    render: () => <NotificationBell />,
    snippet: `<NotificationBell />`,
  },
  {
    name: "center",
    note: "History, read state, do not disturb and clear",
    render: () => (
      <div className="gallery-scroll-box">
        <NotificationCenter />
      </div>
    ),
    snippet: `<NotificationCenter />`,
  },
];

const page: ControlPageProps = {
  title: "Notifications and logs",
  description:
    "notify() toasts and keeps a history the bell and the center show; useHostNotifications turns a backend event into the same notifications. LogView follows the demo backend's log stream.",
  sections: [
    { id: "notify", title: "notify", content: <StateMatrix states={notifyStates} minCellWidth="12rem" /> },
    {
      id: "backend",
      title: "From the backend",
      description: "The demo backend's demo.notify sends a toast event; errors carry a Retry action.",
      content: <BackendNotices />,
    },
    { id: "center", title: "Bell and history", content: <StateMatrix states={centerStates} minCellWidth="22rem" /> },
    {
      id: "log",
      title: "LogView",
      description: "useLogStream on the demo backend's log event, filtered by level, following the tail.",
      content: <LiveLog />,
    },
  ],
};

export default function NotificationsPage() {
  return <ControlPage {...page} />;
}
