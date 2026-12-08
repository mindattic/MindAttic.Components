import {
  Checkbox,
  Chip,
  Combo,
  FormRow,
  NumberBox,
  Radio,
  RadioGroup,
  Range,
  Select,
  TextArea,
  Textbox,
  Toggle,
  type ListOption,
} from "@mindattic/electron-react";
import type { ReactNode } from "react";
import { ControlPage, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";

type FieldState = "default" | "focus" | "disabled" | "invalid" | "placeholder";

const fieldStates: readonly FieldState[] = ["default", "focus", "disabled", "invalid", "placeholder"];

const notes: Partial<Record<FieldState, string>> = {
  focus: "Tab to it: the focus ring shows for keyboard focus only",
  invalid: "FormRow error marks the control invalid and is announced",
};

const fruit: readonly ListOption[] = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry", description: "In season" },
  { value: "durian", label: "Durian", disabled: true },
];

interface Field {
  /** The control in a state; `placeholder` is set only in the placeholder state. */
  readonly control: (state: FieldState, placeholder: string | undefined) => ReactNode;
  /** The control's JSX in a state, without the FormRow. */
  readonly code: (state: FieldState) => string;
  /** Which states apply. Default all. */
  readonly states?: readonly FieldState[];
}

/** Each state of a field inside a FormRow: disabled and invalid come from the row, placeholder from the control. */
function fieldMatrix(label: string, { control, code, states = fieldStates }: Field): readonly ControlState[] {
  return states.map((state) => {
    const disabled = state === "disabled";
    const error = state === "invalid" ? "This value is not allowed." : undefined;
    const row = `<FormRow label="${label}"${disabled ? " disabled" : ""}${error ? ` error="${error}"` : ""}>`;
    return {
      name: state,
      note: notes[state],
      render: () => (
        <FormRow label={label} layout="vertical" disabled={disabled} error={error}>
          {control(state, state === "placeholder" ? "Type here" : undefined)}
        </FormRow>
      ),
      snippet: `${row}\n  ${code(state)}\n</FormRow>`,
    };
  });
}

const valued = (state: FieldState) => state !== "placeholder";
const placeholderProp = (state: FieldState) => (state === "placeholder" ? ` placeholder="Type here"` : "");

const textbox = fieldMatrix("Name", {
  control: (state, placeholder) => (
    <Textbox defaultValue={valued(state) ? "Ada Lovelace" : ""} placeholder={placeholder} clearable />
  ),
  code: (state) =>
    `<Textbox${valued(state) ? ` defaultValue="Ada Lovelace"` : ""}${placeholderProp(state)} clearable />`,
});

const secret: readonly ControlState[] = [
  {
    name: "secret",
    note: "Masked until the eye button reveals it",
    render: () => (
      <FormRow label="API key" layout="vertical">
        <Textbox secret defaultValue="sk-demo-1234" />
      </FormRow>
    ),
    snippet: `<FormRow label="API key">\n  <Textbox secret defaultValue="sk-demo-1234" />\n</FormRow>`,
  },
];

const textArea = fieldMatrix("Notes", {
  control: (state, placeholder) => (
    <TextArea
      autoGrow
      maxRows={6}
      defaultValue={valued(state) ? "Grows with its text\nup to six rows." : ""}
      placeholder={placeholder}
    />
  ),
  code: (state) => `<TextArea autoGrow maxRows={6}${placeholderProp(state)} />`,
});

const numberBox = fieldMatrix("Quantity", {
  control: (state, placeholder) => (
    <NumberBox
      defaultValue={valued(state) ? 3 : null}
      min={0}
      max={10}
      stepper
      suffix="pcs"
      placeholder={placeholder}
    />
  ),
  code: (state) =>
    `<NumberBox${valued(state) ? " defaultValue={3}" : ""} min={0} max={10} stepper suffix="pcs"${placeholderProp(state)} />`,
});

const select = fieldMatrix("Fruit", {
  control: (state) => (
    <Select
      options={fruit}
      defaultValue={valued(state) ? "banana" : null}
      placeholder={state === "placeholder" ? "Pick a fruit" : undefined}
    />
  ),
  code: (state) =>
    `<Select options={fruit}${valued(state) ? ` defaultValue="banana"` : ` placeholder="Pick a fruit"`} />`,
});

const selectEmpty: readonly ControlState[] = [
  {
    name: "empty",
    note: "No options: the list shows emptyText",
    render: () => (
      <FormRow label="Fruit" layout="vertical">
        <Select options={[]} placeholder="Nothing to pick" emptyText="No fruit in stock" />
      </FormRow>
    ),
    snippet: `<Select options={[]} placeholder="Nothing to pick" emptyText="No fruit in stock" />`,
  },
];

const combo = fieldMatrix("Fruit", {
  control: (state, placeholder) => (
    <Combo
      options={fruit}
      defaultValue={valued(state) ? "Cherry" : ""}
      placeholder={placeholder}
      emptyText="No match"
    />
  ),
  code: (state) =>
    `<Combo options={fruit}${valued(state) ? ` defaultValue="Cherry"` : ""}${placeholderProp(state)} emptyText="No match" />`,
});

const choiceStates: readonly FieldState[] = ["default", "focus", "disabled", "invalid"];

const checkbox = fieldMatrix("Terms", {
  states: choiceStates,
  control: () => (
    <>
      <Checkbox defaultChecked>I agree</Checkbox>
      <Checkbox indeterminate>Some of them</Checkbox>
    </>
  ),
  code: () => `<Checkbox defaultChecked>I agree</Checkbox>\n  <Checkbox indeterminate>Some of them</Checkbox>`,
});

const toggle = fieldMatrix("Notifications", {
  states: choiceStates,
  control: () => <Toggle defaultChecked>Send me updates</Toggle>,
  code: () => `<Toggle defaultChecked>Send me updates</Toggle>`,
});

const radio = fieldMatrix("Size", {
  states: choiceStates,
  control: () => (
    <RadioGroup defaultValue="m" orientation="horizontal">
      <Radio value="s">Small</Radio>
      <Radio value="m">Medium</Radio>
      <Radio value="l">Large</Radio>
    </RadioGroup>
  ),
  code: () =>
    `<RadioGroup defaultValue="m" orientation="horizontal">\n    <Radio value="s">Small</Radio>\n    <Radio value="m">Medium</Radio>\n  </RadioGroup>`,
});

const range = fieldMatrix("Volume", {
  states: choiceStates,
  control: () => <Range defaultValue={40} min={0} max={100} showValue formatValue={(value) => `${String(value)}%`} />,
  code: () => "<Range defaultValue={40} min={0} max={100} showValue formatValue={(v) => `${v}%`} />",
});

const chips: readonly ControlState[] = [
  { name: "default", render: () => <Chip>Label</Chip>, snippet: `<Chip>Label</Chip>` },
  {
    name: "selectable",
    note: "Space or Enter toggles it",
    render: () => (
      <>
        <Chip selectable>Off</Chip>
        <Chip selectable defaultSelected>
          On
        </Chip>
      </>
    ),
    snippet: `<Chip selectable defaultSelected>On</Chip>`,
  },
  {
    name: "removable",
    note: "Delete or Backspace removes it",
    render: () => (
      <Chip icon={""} onRemove={() => undefined} removeLabel="Remove tag">
        Tag
      </Chip>
    ),
    snippet: `<Chip icon="\\uE8EC" onRemove={remove} removeLabel="Remove tag">Tag</Chip>`,
  },
  {
    name: "disabled",
    render: () => (
      <Chip selectable disabled>
        Disabled
      </Chip>
    ),
    snippet: `<Chip selectable disabled>Disabled</Chip>`,
  },
];

const page: ControlPageProps = {
  title: "Inputs",
  description:
    "Every form input inside a FormRow, which gives it a label, hint and error and passes disabled and invalid down. Each is shown default, focused, disabled, invalid and with a placeholder where it has one.",
  sections: [
    { id: "textbox", title: "Textbox", content: <StateMatrix states={[...textbox, ...secret]} /> },
    { id: "text-area", title: "TextArea", content: <StateMatrix states={textArea} /> },
    { id: "number-box", title: "NumberBox", content: <StateMatrix states={numberBox} /> },
    { id: "select", title: "Select", content: <StateMatrix states={[...select, ...selectEmpty]} /> },
    { id: "combo", title: "Combo", content: <StateMatrix states={combo} /> },
    { id: "checkbox", title: "Checkbox", content: <StateMatrix states={checkbox} /> },
    { id: "toggle", title: "Toggle", content: <StateMatrix states={toggle} /> },
    { id: "radio", title: "Radio", content: <StateMatrix states={radio} minCellWidth="20rem" /> },
    { id: "range", title: "Range", content: <StateMatrix states={range} /> },
    { id: "chip", title: "Chip", content: <StateMatrix states={chips} minCellWidth="12rem" /> },
  ],
};

export default function InputsPage() {
  return <ControlPage {...page} />;
}
