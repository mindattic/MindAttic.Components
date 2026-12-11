import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode, type SyntheticEvent } from "react";
import { Button } from "../Button/Button.js";
import { Modal, type ModalProps } from "../Modal/Modal.js";
import { Textbox } from "../Textbox/Textbox.js";
import { dialogRequests, registerDialogHost, subscribeDialogs, type DialogRequest } from "../../services/dialogs.js";

export interface DialogAction {
  readonly label: string;
  /** What onResult receives when it is pressed. */
  readonly value: string;
  /** The highlighted (MaPrimaryButton) action, which also takes focus. */
  readonly primary?: boolean;
}

export interface DialogProps extends Omit<ModalProps, "footer" | "onClose"> {
  /** The buttons, left to right. Default a single OK. */
  readonly actions?: readonly DialogAction[];
  /** Called with the pressed action's value, or null for Esc, the backdrop or the close button. */
  readonly onResult: (value: string | null) => void;
}

const OK: readonly DialogAction[] = [{ label: "OK", value: "ok", primary: true }];

/** A Modal with a row of action buttons, as WPF's MaMessageBox; it answers through onResult. */
export function Dialog({ actions = OK, onResult, role = "alertdialog", children, ...rest }: DialogProps) {
  const primary = useRef<HTMLButtonElement | null>(null);
  return (
    <Modal
      {...rest}
      role={role}
      initialFocus={rest.initialFocus ?? primary}
      onClose={() => { onResult(null); }}
      footer={actions.map((action) => (
        <Button
          key={action.value}
          ref={action.primary ? primary : undefined}
          variant={action.primary ? "primary" : "default"}
          onClick={() => { onResult(action.value); }}
        >
          {action.label}
        </Button>
      ))}
    >
      {children}
    </Modal>
  );
}

function PromptBody({ request, onDone }: { request: Extract<DialogRequest, { kind: "prompt" }>; onDone: (value: string | null) => void }) {
  const o = request.options;
  const [value, setValue] = useState(o.defaultValue ?? "");
  const [error, setError] = useState<string | undefined>(undefined);
  const input = useRef<HTMLInputElement | null>(null);
  const formId = useId();
  const errorId = useId();

  useEffect(() => {
    input.current?.select();
  }, []);

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const problem = o.validate?.(value);
    setError(problem);
    if (problem === undefined) onDone(value);
  };

  return (
    <Modal
      open
      size="sm"
      title={o.title}
      initialFocus={input}
      onClose={() => { onDone(null); }}
      footer={
        <>
          <Button onClick={() => { onDone(null); }}>{o.cancelLabel ?? "Cancel"}</Button>
          <Button type="submit" form={formId} variant="primary">
            {o.confirmLabel ?? "OK"}
          </Button>
        </>
      }
    >
      <form id={formId} className="ma-dialog__prompt" onSubmit={submit}>
        {o.message !== undefined && o.message !== null && <p className="ma-dialog__message">{o.message}</p>}
        <Textbox
          ref={input}
          aria-label={o.label ?? "Value"}
          placeholder={o.placeholder}
          value={value}
          onValueChange={(next) => {
            setValue(next);
            setError(undefined);
          }}
          invalid={error !== undefined}
          aria-describedby={error !== undefined ? errorId : undefined}
        />
        {error !== undefined && (
          <p id={errorId} className="ma-dialog__error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

function RequestDialog({ request }: { request: DialogRequest }): ReactNode {
  switch (request.kind) {
    case "alert":
      return (
        <Dialog open size="sm" title={request.options.title} actions={[{ label: request.options.okLabel ?? "OK", value: "ok", primary: true }]} onResult={() => { request.resolve(); }}>
          <p className="ma-dialog__message">{request.options.message}</p>
        </Dialog>
      );
    case "confirm":
      return (
        <Dialog
          open
          size="sm"
          title={request.options.title}
          actions={[
            { label: request.options.cancelLabel ?? "Cancel", value: "cancel" },
            { label: request.options.confirmLabel ?? "OK", value: "confirm", primary: true },
          ]}
          onResult={(value) => { request.resolve(value === "confirm"); }}
        >
          <p className="ma-dialog__message">{request.options.message}</p>
        </Dialog>
      );
    case "prompt":
      return <PromptBody request={request} onDone={(value) => { request.resolve(value); }} />;
  }
}

/**
 * Shows what alert(), confirm() and prompt() ask, one at a time in order. Mount it once near the app's root (the
 * Shell does); without it those calls fall back to the browser's own dialogs.
 */
export function DialogHost() {
  const requests = useSyncExternalStore(subscribeDialogs, dialogRequests, dialogRequests);
  useEffect(() => registerDialogHost(), []);
  const first = requests[0];
  return first ? <RequestDialog key={first.id} request={first} /> : null;
}
