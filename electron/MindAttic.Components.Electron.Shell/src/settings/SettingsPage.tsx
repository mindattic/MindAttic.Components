import { EmptyState, Textbox } from "@mindattic/electron-react";
import { useEffect, useState } from "react";
import type { PageProps, SettingsContribution } from "../contributions.js";
import type { Registered } from "../registry.js";
import { useShell } from "../ShellContext.js";
import { SettingFieldRow } from "./fieldRenderers.js";
import type { SettingField } from "./settingsStore.js";

function matches(text: string | undefined, query: string): boolean {
  return text?.toLowerCase().includes(query) ?? false;
}

/** The fields of `section` that match `query`; every field when the query or the section's own title matches. */
function shownFields(section: Registered<SettingsContribution>, query: string): readonly SettingField[] {
  const fields = section.fields ?? [];
  if (query === "" || matches(section.title, query) || matches(section.description, query)) return fields;
  return fields.filter(
    (field) => matches(field.label, query) || matches(field.description, query) || matches(field.key, query),
  );
}

/** The DOM id of a settings section, for links such as /settings?section=appearance. */
export function settingsSectionId(id: string): string {
  return `ma-settings-${id}`;
}

/**
 * The Settings page: every settings contribution as a titled section of FormRows, filtered by the search box (by
 * section, label, description or key). A `section` query parameter scrolls that section into view.
 */
export function SettingsPage({ params }: PageProps) {
  const { registry } = useShell();
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();

  useEffect(() => {
    if (params.section) document.getElementById(settingsSectionId(params.section))?.scrollIntoView({ block: "start" });
  }, [params.section]);

  const sections = registry.settings
    .map((section) => ({ section, fields: shownFields(section, query) }))
    .filter(
      ({ section, fields }) =>
        fields.length > 0 || (section.component !== undefined && (query === "" || matches(section.title, query))),
    );

  return (
    <div className="ma-settings">
      <header className="ma-settings__header">
        <h1 className="ma-settings__title">Settings</h1>
        <Textbox
          type="search"
          aria-label="Search settings"
          placeholder="Search settings"
          clearable
          value={search}
          onValueChange={setSearch}
        />
      </header>
      {sections.length === 0 ? (
        <EmptyState title="No settings match" description={`Nothing matches "${search.trim()}".`} />
      ) : (
        sections.map(({ section, fields }) => {
          const Custom = section.component;
          return (
            <section
              key={section.id}
              id={settingsSectionId(section.id)}
              className="ma-settings__section"
              aria-labelledby={`${settingsSectionId(section.id)}-title`}
            >
              <h2 id={`${settingsSectionId(section.id)}-title`} className="ma-settings__section-title">
                {section.title}
              </h2>
              {section.description && <p className="ma-settings__section-description">{section.description}</p>}
              {fields.map((field) => (
                <SettingFieldRow key={field.key} field={field} />
              ))}
              {Custom && <Custom />}
            </section>
          );
        })
      )}
    </div>
  );
}
