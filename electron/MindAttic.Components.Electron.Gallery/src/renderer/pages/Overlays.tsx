import {
  alert,
  Avatar,
  Badge,
  Button,
  Card,
  confirm,
  EmptyState,
  Modal,
  ProgressBar,
  prompt,
  Spinner,
  toast,
  Tooltip,
  type AvatarProps,
  type BadgeKind,
  type ProgressBarProps,
  type SpinnerProps,
  type ToastKind,
  type TooltipSide,
} from "@mindattic/electron-react";
import { useState } from "react";
import { ControlPage, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";

const badgeKinds: readonly BadgeKind[] = ["neutral", "info", "good", "warn", "bad", "busy", "asking", "idle"];
const toastKinds: readonly ToastKind[] = ["info", "success", "warning", "error"];
const tooltipSides: readonly TooltipSide[] = ["top", "bottom", "left", "right"];
const tones: readonly NonNullable<ProgressBarProps["tone"]>[] = ["accent", "good", "warn", "bad"];
const spinnerSizes: readonly NonNullable<SpinnerProps["size"]>[] = ["xs", "sm", "md", "lg"];
const avatarStatuses: readonly NonNullable<AvatarProps["status"]>[] = ["online", "busy", "away", "offline"];

function ModalDemo() {
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <Button
        onClick={() => {
          setOpen(true);
        }}
      >
        Open modal
      </Button>
      <Modal
        open={open}
        onClose={close}
        title="Rename project"
        footer={
          <>
            <Button onClick={close}>Cancel</Button>
            <Button variant="primary" onClick={close}>
              Rename
            </Button>
          </>
        }
      >
        <p>Focus stays inside until it closes; Escape or the backdrop closes it and focus returns to the button.</p>
      </Modal>
    </>
  );
}

const dialogStates: readonly ControlState[] = [
  {
    name: "Modal",
    render: () => <ModalDemo />,
    snippet: `<Modal open={open} onClose={close} title="Rename project" footer={<Button onClick={close}>Cancel</Button>}>...</Modal>`,
  },
  {
    name: "alert",
    render: () => (
      <Button onClick={() => void alert({ title: "Saved", message: "The file was saved." })}>alert()</Button>
    ),
    snippet: `await alert({ title: "Saved", message: "The file was saved." });`,
  },
  {
    name: "confirm",
    render: () => (
      <Button
        onClick={() =>
          void confirm({ title: "Delete file?", message: "This cannot be undone.", confirmLabel: "Delete" }).then(
            (yes) => {
              toast(yes ? "Deleted" : "Kept");
            },
          )
        }
      >
        confirm()
      </Button>
    ),
    snippet: `if (await confirm({ title: "Delete file?", message: "This cannot be undone.", confirmLabel: "Delete" })) remove();`,
  },
  {
    name: "prompt",
    note: "With validation",
    render: () => (
      <Button
        onClick={() =>
          void prompt({
            title: "New branch",
            label: "Name",
            placeholder: "feature/...",
            validate: (value) => (value.trim() ? undefined : "A name is required."),
          }).then((name) => {
            if (name !== null) toast(`Created ${name}`);
          })
        }
      >
        prompt()
      </Button>
    ),
    snippet: `const name = await prompt({ title: "New branch", label: "Name", validate: (v) => (v ? undefined : "Required.") });`,
  },
];

const toastStates: readonly ControlState[] = toastKinds.map((kind) => ({
  name: kind,
  render: () => (
    <Button
      onClick={() => {
        toast({
          kind,
          title: kind,
          message: `A ${kind} toast.`,
          actions: kind === "error" ? [{ label: "Retry", onClick: () => undefined }] : undefined,
        });
      }}
    >
      Show {kind}
    </Button>
  ),
  snippet: `toast({ kind: "${kind}", title: "${kind}", message: "A ${kind} toast." });`,
}));

const tooltipStates: readonly ControlState[] = [
  ...tooltipSides.map((side) => ({
    name: side,
    note: "Shows on hover and on keyboard focus",
    render: () => (
      <Tooltip content={`Tooltip on the ${side}`} side={side}>
        <Button>Hover or focus</Button>
      </Tooltip>
    ),
    snippet: `<Tooltip content="Help text" side="${side}"><Button>Hover</Button></Tooltip>`,
  })),
  {
    name: "disabled",
    render: () => (
      <Tooltip content="Never shown" disabled>
        <Button>No tooltip</Button>
      </Tooltip>
    ),
    snippet: `<Tooltip content="..." disabled>...</Tooltip>`,
  },
];

const progressStates: readonly ControlState[] = [
  ...tones.map((tone) => ({
    name: tone,
    render: () => <ProgressBar value={64} tone={tone} label="Upload" showLabel />,
    snippet: `<ProgressBar value={64} tone="${tone}" label="Upload" showLabel />`,
  })),
  {
    name: "indeterminate",
    note: "No value",
    render: () => <ProgressBar label="Working" />,
    snippet: `<ProgressBar label="Working" />`,
  },
  {
    name: "spinner",
    render: () => (
      <>
        {spinnerSizes.map((size) => (
          <Spinner key={size} size={size} label={`Loading, ${size}`} />
        ))}
      </>
    ),
    snippet: `<Spinner size="md" label="Loading" />`,
  },
];

const cardStates: readonly ControlState[] = [
  {
    name: "outlined",
    render: () => (
      <Card
        title="Build 214"
        subtitle="main, 2 minutes ago"
        icon={""}
        actions={<Button size="sm">Open</Button>}
        footer="Took 3 min 12 s"
      >
        All 1,204 tests passed.
      </Card>
    ),
    snippet: `<Card title="Build 214" subtitle="main" actions={<Button size="sm">Open</Button>} footer="Took 3 min">...</Card>`,
  },
  {
    name: "selected",
    render: () => (
      <Card title="Selected" selected>
        Outlined as chosen.
      </Card>
    ),
    snippet: `<Card title="Selected" selected>...</Card>`,
  },
  {
    name: "flat",
    render: () => (
      <Card title="Flat" appearance="flat">
        No border.
      </Card>
    ),
    snippet: `<Card title="Flat" appearance="flat">...</Card>`,
  },
  {
    name: "empty state",
    render: () => (
      <EmptyState
        icon={""}
        title="No projects yet"
        description="Create one to get started."
        actions={<Button variant="primary">New project</Button>}
      />
    ),
    snippet: `<EmptyState title="No projects yet" description="Create one to get started." actions={<Button>New project</Button>} />`,
  },
  {
    name: "empty state, compact",
    render: () => <EmptyState compact title="Nothing found" description="Try another search." />,
    snippet: `<EmptyState compact title="Nothing found" />`,
  },
];

const badgeStates: readonly ControlState[] = [
  {
    name: "kinds",
    render: () => (
      <>
        {badgeKinds.map((kind) => (
          <Badge key={kind} kind={kind}>
            {kind}
          </Badge>
        ))}
      </>
    ),
    snippet: `<Badge kind="good">good</Badge>`,
  },
  {
    name: "dot only",
    render: () => (
      <>
        {badgeKinds.map((kind) => (
          <Badge key={kind} kind={kind} dot label={kind} />
        ))}
      </>
    ),
    snippet: `<Badge kind="busy" dot label="Busy" />`,
  },
  {
    name: "avatars",
    render: () => (
      <>
        <Avatar name="Ada Lovelace" size="xs" />
        <Avatar name="Grace Hopper" size="sm" />
        <Avatar name="Alan Turing" size="md" />
        <Avatar name="Edsger Dijkstra" size="lg" square />
      </>
    ),
    snippet: `<Avatar name="Ada Lovelace" size="md" />`,
  },
  {
    name: "avatar status",
    render: () => (
      <>
        {avatarStatuses.map((status) => (
          <Avatar key={status} name={`Status ${status}`} status={status} />
        ))}
      </>
    ),
    snippet: `<Avatar name="Ada Lovelace" status="online" />`,
  },
];

const page: ControlPageProps = {
  title: "Overlays and feedback",
  description: "Modal and the dialog helpers, toasts, tooltips, progress, cards, empty states, badges and avatars.",
  sections: [
    { id: "dialogs", title: "Modal and dialogs", content: <StateMatrix states={dialogStates} /> },
    { id: "toasts", title: "Toasts", content: <StateMatrix states={toastStates} minCellWidth="12rem" /> },
    { id: "tooltips", title: "Tooltip", content: <StateMatrix states={tooltipStates} minCellWidth="12rem" /> },
    { id: "progress", title: "ProgressBar and Spinner", content: <StateMatrix states={progressStates} /> },
    { id: "cards", title: "Card and EmptyState", content: <StateMatrix states={cardStates} minCellWidth="20rem" /> },
    { id: "badges", title: "Badge and Avatar", content: <StateMatrix states={badgeStates} minCellWidth="20rem" /> },
  ],
};

export default function OverlaysPage() {
  return <ControlPage {...page} />;
}
