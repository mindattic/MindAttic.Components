import { useId, useMemo, useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { FormRow } from "../../controls/FormRow/FormRow.js";
import { NumberBox } from "../../controls/NumberBox/NumberBox.js";
import { Select } from "../../controls/Select/Select.js";
import { Textbox } from "../../controls/Textbox/Textbox.js";
import { Toggle } from "../../controls/Toggle/Toggle.js";
import { cx } from "../../cx.js";
import { groupByCategory, matchesPropertySearch, resolveSchema, type PropertyDescriptor, type ResolvedProperty } from "./propertySchema.js";

export interface PropertyGridProps<T extends object> extends Omit<ComponentPropsWithRef<"div">, "children" | "onChange"> {
  /** The object edited. PropertyGrid never changes it: each edit is reported through onPropertyChange. */
  readonly value: T;
  /** Which properties show and how; default one per primitive field, its type read from the value. */
  readonly schema?: readonly PropertyDescriptor[];
  /** Called once per edited property with its key, the new value and the object with that change applied. */
  readonly onPropertyChange?: (key: string, value: unknown, next: T) => void;
  /** Show the search box. Default true. */
  readonly searchable?: boolean;
  /** Everything read-only. Default false. */
  readonly readOnly?: boolean;
  /** Shown when the search matches nothing. */
  readonly emptyText?: ReactNode;
  /** The region's accessible name. Default "Properties". */
  readonly label?: string;
}

/** Segoe Fluent Icons ChevronDown and ChevronRight. */
const OPEN = "";
const CLOSED = "";

function Editor({ property, value, disabled, onValue }: { property: ResolvedProperty; value: unknown; disabled: boolean; onValue: (value: unknown) => void }) {
  switch (property.type) {
    case "number":
      return (
        <NumberBox
          value={typeof value === "number" ? value : value == null || value === "" ? null : Number(value)}
          min={property.min}
          max={property.max}
          step={property.step}
          disabled={disabled}
          onValueChange={onValue}
        />
      );
    case "boolean":
      return <Toggle checked={Boolean(value)} disabled={disabled} onCheckedChange={onValue} />;
    case "select":
      return <Select options={property.options ?? []} value={value} disabled={disabled} onValueChange={onValue} />;
    default:
      return <Textbox value={value == null ? "" : String(value)} disabled={disabled} onValueChange={onValue} />;
  }
}

/**
 * Edits an object's properties by category, as WinForms' and WPF's property grids: each property gets the core input
 * for its type (Textbox, NumberBox, Toggle or Select) in a FormRow with its description as the hint; read-only ones
 * are disabled. A search box narrows by label, key, category or description; categories collapse. Every change
 * reports that one property.
 */
export function PropertyGrid<T extends object>({
  value,
  schema,
  onPropertyChange,
  searchable = true,
  readOnly = false,
  emptyText = "No matching properties",
  label = "Properties",
  className,
  ...rest
}: PropertyGridProps<T>) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const properties = useMemo(() => resolveSchema(value, schema), [value, schema]);
  const groups = useMemo(() => groupByCategory(properties.filter((p) => matchesPropertySearch(p, query))), [properties, query]);
  const record = value as Record<string, unknown>;

  const toggle = (category: string) =>
    setCollapsed((old) => {
      const next = new Set(old);
      if (!next.delete(category)) next.add(category);
      return next;
    });

  return (
    <div {...rest} role="region" aria-label={label} className={cx("ma-propertygrid", className)}>
      {searchable && (
        <div className="ma-propertygrid__search">
          <Textbox type="search" clearable placeholder="Search properties" aria-label="Search properties" value={query} onValueChange={setQuery} />
        </div>
      )}
      <div className="ma-propertygrid__body">
        {groups.length === 0 && <div className="ma-propertygrid__empty">{emptyText}</div>}
        {groups.map(({ category, properties: list }, g) => {
          const open = query.trim() !== "" || !collapsed.has(category);
          const headingId = `${id}-cat-${g}`;
          return (
            <section key={category} className="ma-propertygrid__category" aria-labelledby={headingId}>
              <h3 className="ma-propertygrid__heading" id={headingId}>
                <button type="button" className="ma-propertygrid__toggle" aria-expanded={open} onClick={() => toggle(category)}>
                  <span className="ma-propertygrid__chevron ma-icon" aria-hidden="true">
                    {open ? OPEN : CLOSED}
                  </span>
                  {category}
                </button>
              </h3>
              {open && (
                <div className="ma-propertygrid__rows">
                  {list.map((property) => {
                    const disabled = readOnly || property.readOnly === true;
                    return (
                      <FormRow key={property.key} label={property.label} hint={property.description} disabled={disabled} className="ma-propertygrid__row">
                        <Editor
                          property={property}
                          value={record[property.key]}
                          disabled={disabled}
                          onValue={(next) => onPropertyChange?.(property.key, next, { ...value, [property.key]: next })}
                        />
                      </FormRow>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
