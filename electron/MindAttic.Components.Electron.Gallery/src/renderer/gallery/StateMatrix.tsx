import type { ReactNode } from "react";
import { useCompareThemes } from "./ControlPage";
import { Snippet } from "./Snippet";

/** One state of a control: its name, the control in that state and the code that makes it. */
export interface ControlState {
  /** e.g. "default", "focus", "disabled", "invalid", "busy", "empty". */
  readonly name: string;
  readonly render: () => ReactNode;
  readonly snippet?: string;
  /** A line under the name. */
  readonly note?: string;
}

export interface StateMatrixProps {
  readonly states: readonly ControlState[];
  /** The narrowest a cell gets, as CSS. Default "16rem". */
  readonly minCellWidth?: string;
}

/** The themes a matrix shows side by side when its page compares themes. */
export const comparedThemes = ["dark", "light"] as const;

/** A control rendered across its named states in a grid, each beside its usage snippet. */
export function StateMatrix({ states, minCellWidth = "16rem" }: StateMatrixProps) {
  const compare = useCompareThemes();
  return (
    <div className="gallery-matrix" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${minCellWidth}, 1fr))` }}>
      {states.map((state) => (
        <figure key={state.name} className="gallery-matrix__cell">
          <figcaption className="gallery-matrix__name">
            {state.name}
            {state.note && <span className="gallery-matrix__note">{state.note}</span>}
          </figcaption>
          {compare ? (
            comparedThemes.map((theme) => (
              <div key={theme} className="gallery-matrix__stage" data-theme={theme}>
                <span className="gallery-matrix__theme">{theme}</span>
                {state.render()}
              </div>
            ))
          ) : (
            <div className="gallery-matrix__stage">{state.render()}</div>
          )}
          {state.snippet && <Snippet code={state.snippet} />}
        </figure>
      ))}
    </div>
  );
}
