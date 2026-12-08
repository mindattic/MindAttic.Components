import { cx, FormRow, useTheme, type ThemeChoice } from "@mindattic/electron-react";
import { useId } from "react";

export interface ThemePickerProps {
  /** Names the group. Default "Theme". */
  readonly label?: string;
  readonly className?: string;
}

function Swatch({ theme }: { readonly theme?: string }) {
  return (
    <span className="ma-theme-picker__swatch" data-theme={theme} aria-hidden="true">
      <span className="ma-theme-picker__chrome" />
      <span className="ma-theme-picker__accent" />
      <span className="ma-theme-picker__text" />
    </span>
  );
}

/**
 * A swatch per theme the tokens ship plus System (which follows prefers-color-scheme), as a radio group: arrow keys
 * move and choose, and the choice applies live and is saved.
 */
export function ThemePicker({ label = "Theme", className }: ThemePickerProps) {
  const { choice, setTheme, themes } = useTheme();
  const name = useId();
  const options: { readonly value: ThemeChoice; readonly label: string }[] = [
    { value: "system", label: "System" },
    ...themes.map((theme) => ({ value: theme.name, label: theme.label })),
  ];
  return (
    <div role="radiogroup" aria-label={label} className={cx("ma-theme-picker", className)}>
      {options.map((option) => (
        <label
          key={option.value}
          className={cx("ma-theme-picker__option", choice === option.value && "ma-theme-picker__option--checked")}
        >
          <input
            type="radio"
            className="ma-theme-picker__input"
            name={name}
            value={option.value}
            checked={choice === option.value}
            onChange={() => {
              setTheme(option.value);
            }}
          />
          {option.value === "system" ? (
            <span className="ma-theme-picker__system" aria-hidden="true">
              <Swatch theme="light" />
              <Swatch theme="dark" />
            </span>
          ) : (
            <Swatch theme={option.value} />
          )}
          <span className="ma-theme-picker__label">{option.label}</span>
        </label>
      ))}
    </div>
  );
}

/** The Appearance section's body: the ThemePicker in a FormRow. */
export function AppearanceSettings() {
  return (
    <FormRow label="Theme" layout="vertical" hint="System follows the light or dark preference of Windows.">
      <ThemePicker />
    </FormRow>
  );
}
