import { Toggle } from "@mindattic/electron-react";
import { useSetting, type PageContribution } from "@mindattic/electron-shell";
import { createContext, use, type ReactNode } from "react";

/** A section of a control page: usually one control's StateMatrix. */
export interface ControlSection {
  /** Unique on its page; the section's anchor. */
  readonly id: string;
  readonly title: string;
  readonly description?: ReactNode;
  readonly content: ReactNode;
}

export interface ControlPageProps {
  readonly title: string;
  readonly description?: ReactNode;
  readonly sections: readonly ControlSection[];
}

/** The setting that shows every page's states in dark and light side by side. */
export const compareThemesSetting = "gallery.compareThemes";

const CompareThemesContext = createContext(false);

/** Whether the page shows each state in dark and light side by side. */
export function useCompareThemes(): boolean {
  return use(CompareThemesContext);
}

/** A gallery page: a title, what the controls are for, a theme-comparison switch and a section per control. */
export function ControlPage({ title, description, sections }: ControlPageProps) {
  const [compare, setCompare] = useSetting<boolean>(compareThemesSetting);
  return (
    <article className="gallery-page">
      <header className="gallery-page__header">
        <div>
          <h1 className="gallery-page__title">{title}</h1>
          {description && <p className="gallery-page__description">{description}</p>}
        </div>
        <Toggle
          checked={compare}
          onCheckedChange={(on) => {
            void setCompare(on);
          }}
        >
          Dark and light side by side
        </Toggle>
      </header>
      {sections.length > 1 && (
        <nav className="gallery-page__toc" aria-label="Sections">
          {sections.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(section.id)?.scrollIntoView({ block: "start" });
              }}
            >
              {section.title}
            </a>
          ))}
        </nav>
      )}
      <CompareThemesContext value={compare}>
        {sections.map((section) => (
          <section key={section.id} id={section.id} className="gallery-section" aria-labelledby={`${section.id}-title`}>
            <h2 id={`${section.id}-title`} className="gallery-section__title">
              {section.title}
            </h2>
            {section.description && <p className="gallery-section__description">{section.description}</p>}
            {section.content}
          </section>
        ))}
      </CompareThemesContext>
    </article>
  );
}

export interface ControlPageSpec extends ControlPageProps {
  readonly id: string;
  /** The sidebar label. Default: title. */
  readonly label?: string;
  readonly icon?: ReactNode;
  readonly order?: number;
}

/** A control page as one Shell page contribution, so adding a control group to the Gallery is one entry. */
export function controlPage({ id, label, icon, order, ...page }: ControlPageSpec): PageContribution {
  return { id, title: label ?? page.title, icon, order, component: () => <ControlPage {...page} /> };
}
