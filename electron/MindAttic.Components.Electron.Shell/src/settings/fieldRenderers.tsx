import { Button, FormRow, NumberBox, openFile, Select, TextArea, Textbox, Toggle } from "@mindattic/electron-react";
import { useId, useState, type ReactNode } from "react";
import type { SettingField } from "./settingsStore.js";
import { useSetting } from "./useSetting.js";

function text(value: unknown): string {
  // eslint-disable-next-line @typescript-eslint/no-base-to-string -- setting values are unknown by type; String() is the intended display
  return String(value ?? "");
}

function FieldInput({
  field,
  value,
  change,
}: {
  readonly field: SettingField;
  readonly value: unknown;
  readonly change: (value: unknown) => void;
}) {
  switch (field.type) {
    case "string":
      return (
        <Textbox value={text(value)} placeholder={field.placeholder} onValueChange={change} secret={field.secret} />
      );
    case "text":
      return <TextArea value={text(value)} placeholder={field.placeholder} onValueChange={change} autoGrow />;
    case "number":
      return (
        <NumberBox
          value={typeof value === "number" ? value : null}
          min={field.min}
          max={field.max}
          step={field.step}
          onValueChange={change}
        />
      );
    case "boolean":
      return <Toggle checked={value === true} onCheckedChange={change} />;
    case "enum":
      return <Select options={field.options} value={text(value)} onValueChange={change} />;
    case "path": {
      const browse = async () => {
        const [path] = await openFile({
          title: field.label,
          defaultPath: text(value) || undefined,
          directory: field.directory,
          filters: field.filters,
        });
        if (path !== undefined) change(path);
      };
      return (
        <Textbox
          value={text(value)}
          onValueChange={change}
          suffix={
            <Button
              size="sm"
              onClick={() =>
                void browse().catch((error: unknown) => {
                  console.error("Choosing a path failed.", error);
                })
              }
            >
              Browse
            </Button>
          }
        />
      );
    }
    default:
      return null;
  }
}

/**
 * One setting as a FormRow: the input for its type (or its custom render), validated on every change and saved when
 * valid, with the error under it otherwise.
 */
export function SettingFieldRow({ field }: { readonly field: SettingField }) {
  const [value, save] = useSetting(field.key);
  const [draft, setDraft] = useState<{ readonly value: unknown } | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const id = useId();
  const shown = draft ? draft.value : value;

  if (draft && Object.is(draft.value, value)) setDraft(undefined);

  const change = (next: unknown) => {
    setDraft({ value: next });
    void save(next).then(setError);
  };

  let input: ReactNode;
  if (field.type === "custom") input = field.render({ value: shown, setValue: change, error, id });
  else input = <FieldInput field={field} value={shown} change={change} />;

  return (
    <FormRow
      label={field.label}
      hint={field.description}
      error={error}
      required={field.required}
      controlId={id}
      className="ma-settings__field"
    >
      {input}
    </FormRow>
  );
}
