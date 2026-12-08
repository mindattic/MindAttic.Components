import { cx } from "@mindattic/electron-react";
import { useRoute } from "../routing/router.js";
import { areaIdOf } from "../routing/areas.js";
import { hashHref, pageLocation, pagePattern } from "../routing/navigate.js";
import { useShell } from "../ShellContext.js";

export interface SidebarNavProps {
  /** The navigation's accessible name. Default "Pages". */
  readonly label?: string;
}

/**
 * The registry's sidebar pages in contribution order, each a link with its icon and title; the routed page is marked
 * aria-current. Pages with `sidebar: false` or a `:param` in their path are reached by navigate() instead. With areas,
 * only the routed area's pages are listed.
 */
export function SidebarNav({ label = "Pages" }: SidebarNavProps) {
  const { registry } = useShell();
  const { page: current, area } = useRoute();
  const pages = registry.pages.filter(
    (page) =>
      page.sidebar !== false &&
      !pagePattern(page).includes(":") &&
      (!area || areaIdOf(registry.areas, page) === area.id),
  );
  return (
    <nav className="ma-shell-nav" aria-label={label}>
      <ul className="ma-shell-nav__list">
        {pages.map((page) => {
          const active = page.id === current?.id;
          return (
            <li key={page.id}>
              <a
                className={cx("ma-shell-nav__link", active && "ma-shell-nav__link--active")}
                href={hashHref(pageLocation(page))}
                aria-current={active ? "page" : undefined}
                title={page.title}
              >
                <span className="ma-shell-nav__icon ma-icon" aria-hidden="true">
                  {page.icon}
                </span>
                <span className="ma-shell-nav__label">{page.title}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
