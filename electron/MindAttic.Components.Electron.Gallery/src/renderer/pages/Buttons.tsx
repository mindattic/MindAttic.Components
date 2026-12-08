import {
  Button,
  buttonPreset,
  buttonPresetNames,
  buttonVariantNames,
  IconButton,
  ToolButton,
  type ButtonSize,
} from "@mindattic/electron-react";
import { ControlPage, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";

const sizes: readonly ButtonSize[] = ["sm", "md", "lg"];

const add = "\uE710";
const pin = "\uE718";
const settings = "\uE713";

const buttonStates: readonly ControlState[] = [
  { name: "default", render: () => <Button>Save</Button>, snippet: `<Button>Save</Button>` },
  {
    name: "focus",
    note: "Tab to it: the focus ring shows for keyboard focus only",
    render: () => <Button>Focus me</Button>,
    snippet: `<Button>Focus me</Button>`,
  },
  { name: "disabled", render: () => <Button disabled>Save</Button>, snippet: `<Button disabled>Save</Button>` },
  {
    name: "busy",
    note: "Spinner, aria-busy, clicks ignored, focus kept",
    render: () => <Button busy>Saving</Button>,
    snippet: `<Button busy>Saving</Button>`,
  },
  {
    name: "toggle",
    note: "Space or Enter flips aria-pressed",
    render: () => (
      <>
        <Button toggle>Off</Button>
        <Button toggle defaultPressed>
          On
        </Button>
      </>
    ),
    snippet: `<Button toggle defaultPressed>On</Button>`,
  },
  {
    name: "icon",
    render: () => (
      <>
        <Button icon={add}>Add</Button>
        <Button icon={add} iconPosition="end">
          Add
        </Button>
        <Button icon={settings} iconOnly label="Settings" />
      </>
    ),
    snippet: `<Button icon="\uE710">Add</Button>\n<Button icon="\uE713" iconOnly label="Settings" />`,
  },
  {
    name: "selected",
    render: () => (
      <Button variant="tile" selected>
        Selected tile
      </Button>
    ),
    snippet: `<Button variant="tile" selected>Selected tile</Button>`,
  },
];

function VariantMatrix() {
  return (
    <StateMatrix
      states={buttonVariantNames().map((variant) => ({
        name: variant,
        render: () => (
          <>
            <Button variant={variant} accent={variant === "accent-tile" ? "var(--ma-good)" : undefined}>
              {variant}
            </Button>
            <Button variant={variant} disabled>
              Disabled
            </Button>
          </>
        ),
        snippet: `<Button variant="${variant}">${variant}</Button>`,
      }))}
    />
  );
}

const sizeStates: readonly ControlState[] = sizes.map((size) => ({
  name: size,
  render: () => (
    <>
      <Button size={size}>Button</Button>
      <Button size={size} variant="primary" icon={add}>
        Add
      </Button>
    </>
  ),
  snippet: `<Button size="${size}">Button</Button>`,
}));

function PresetMatrix() {
  return (
    <StateMatrix
      states={buttonPresetNames().map((preset) => ({
        name: preset,
        render: () => (
          <Button preset={preset} icon={buttonPreset(preset)?.iconOnly ? pin : undefined} label={preset}>
            {preset}
          </Button>
        ),
        snippet: `<Button preset="${preset}">${preset}</Button>`,
      }))}
    />
  );
}

const iconButtonStates: readonly ControlState[] = [
  {
    name: "default",
    render: () => <IconButton icon={add} label="Add" />,
    snippet: `<IconButton icon="\uE710" label="Add" />`,
  },
  {
    name: "disabled",
    render: () => <IconButton icon={add} label="Add" disabled />,
    snippet: `<IconButton icon="\uE710" label="Add" disabled />`,
  },
  {
    name: "busy",
    render: () => <IconButton icon={add} label="Adding" busy />,
    snippet: `<IconButton icon="\uE710" label="Adding" busy />`,
  },
  {
    name: "toggle",
    render: () => <IconButton icon={pin} label="Pin" toggle defaultPressed />,
    snippet: `<IconButton icon="\uE718" label="Pin" toggle defaultPressed />`,
  },
];

const toolButtonStates: readonly ControlState[] = [
  {
    name: "default",
    render: () => <ToolButton icon={settings}>Settings</ToolButton>,
    snippet: `<ToolButton icon="\uE713">Settings</ToolButton>`,
  },
  {
    name: "disabled",
    render: () => (
      <ToolButton icon={settings} disabled>
        Settings
      </ToolButton>
    ),
    snippet: `<ToolButton icon="\uE713" disabled>Settings</ToolButton>`,
  },
  {
    name: "toggle",
    render: () => (
      <ToolButton icon={pin} toggle>
        Pin
      </ToolButton>
    ),
    snippet: `<ToolButton icon="\uE718" toggle>Pin</ToolButton>`,
  },
];

const page: ControlPageProps = {
  title: "Buttons",
  description:
    "One Button for every look: a variant, size, icon, toggle or busy state on it, and the WPF styles as presets by name. IconButton and ToolButton are presets of it.",
  sections: [
    { id: "button-states", title: "Button states", content: <StateMatrix states={buttonStates} /> },
    {
      id: "button-variants",
      title: "Variants",
      description: "Every registered variant, read from buttonVariantNames(); one an app registers shows here too.",
      content: <VariantMatrix />,
    },
    { id: "button-sizes", title: "Sizes", content: <StateMatrix states={sizeStates} /> },
    {
      id: "button-presets",
      title: "Presets",
      description:
        "Every registered preset, read from buttonPresetNames(); the WPF styles by name, and one an app registers shows here too.",
      content: <PresetMatrix />,
    },
    { id: "icon-button", title: "IconButton", content: <StateMatrix states={iconButtonStates} minCellWidth="12rem" /> },
    { id: "tool-button", title: "ToolButton", content: <StateMatrix states={toolButtonStates} minCellWidth="12rem" /> },
  ],
};

export default function ButtonsPage() {
  return <ControlPage {...page} />;
}
