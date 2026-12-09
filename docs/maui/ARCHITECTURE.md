---
layer: design
status: living
ticket: M.COMP-T582
---
# MindAttic.Components.Maui — architecture

The kit for MAUI + Blazor Hybrid apps (feature M.COMP-T503). It is the Blazor counterpart of the Electron React kit
(`docs/electron/ARCHITECTURE.md`): the same tokens, the same control CSS, the same names.

## 1. The rule

- **A MAUI + Blazor Hybrid app takes every control from this kit.** It writes its pages and its contract, never its own
  theme, CSS or controls. A control an app needs and the kit lacks is added to the kit first, then used.

## 2. The projects

| Project (`dotnet/src/` unless noted) | Owns |
|---|---|
| `MindAttic.Components.Maui` | The Razor components and their CSS and JS. A Razor class library on plain `net10.0` with `Microsoft.AspNetCore.Components.Web` only: no MAUI, WebView or ASP.NET host reference, so a plain `net10.0` page library (Orchestrator's `MindAttic.Orchestrator.Blazor`) can reference it. `MaKitRoot` wraps the app and sets `data-theme`. |
| `MindAttic.Components.Bridge.Client` | The UI-neutral .NET client of the Bridge protocol (`docs/electron/PROTOCOL.md`), so the MAUI kit and the WPF shell use one client (M.COMP-T589). |
| `MindAttic.Components.Maui.Native` | Native MAUI code (window, tray, platform calls) that a Razor library cannot hold. |
| the gallery app | Every component in every state and theme, as the Electron Gallery is; the kit's first consumer (M.COMP-T585). |

`MindAttic.Components.Maui` and `MindAttic.Components.Bridge.Client` publish to the local feed through
`dotnet/tools/publish-wpf.ps1 -Package <name>`, with a major version bump (HOUSE-LAW-1).

## 3. Naming

- A component is `Ma<Name>.razor` under `Components/<Group>/` (Inputs, Display, Menus, Overlays, Layout, ...), named as
  its Electron React control is (`Button` there is `MaButton` here). `MaKitRoot` sits at `Components/` itself.
- Its parameters follow the React control's props, PascalCase.

## 4. One source for CSS and JS

- No rule and no hex is written by hand. `wwwroot/mindattic.css` is generated from the Tokens package's CSS and the
  Electron React kit's CSS, and is committed (the pack runs from a `git archive`, which has no `node_modules` or
  `dist`). It is served at `_content/MindAttic.Components.Maui/mindattic.css`; an app links it in its host page.
- `node dotnet/src/MindAttic.Components.Maui/tools/bundle-css.mjs` writes it: the Tokens package's `dist/all.css`
  (palette, scale, every theme), then the React kit's CSS in its `scripts/bundle-css.mjs` order, then the Electron
  Shell's CSS in its own script's order (frame, connection banner), then the kit's own `styles/*.css` for a piece with
  no Electron counterpart (the drag shield MaSidebar uses for want of pointer capture), and copies the Outfit fonts to
  `wwwroot/fonts/`. **Rerun it after a Tokens or React CSS change** (build the Tokens package first)
  and commit the result; a rerun with no change leaves git status clean.
- JS a component needs (terminal, charts, markdown) is bundled from the same npm sources the Electron kit uses, also
  generated and committed, never rewritten.

## 5. The gallery page convention

Each component gets one gallery page that shows it in every state, under every theme the Tokens package has. A
component is done when its page shows it.

## 6. Tests

None yet: no test project and no test runs until the frontends reach their epic milestones (owner rule). Done is a
build with warnings as errors plus a view-only look at the gallery.
