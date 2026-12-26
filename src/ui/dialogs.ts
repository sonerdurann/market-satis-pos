/**
 * Promise-based alert/confirm/prompt — tarayıcı dialog yerine erişilebilir modal.
 * Handler yoksa native alert/confirm/prompt'a düşer.
 */

export type DialogTone = "info" | "warning" | "danger";

export type AlertOptions = {
  title?: string;
  message: string;
  tone?: DialogTone;
  confirmLabel?: string;
};

export type ConfirmOptions = {
  title?: string;
  message: string;
  tone?: DialogTone;
  confirmLabel?: string;
  cancelLabel?: string;
};

export type PromptOptions = {
  title?: string;
  message: string;
  tone?: DialogTone;
  confirmLabel?: string;
  cancelLabel?: string;
  inputLabel?: string;
  /** İkinci alan (ör. parola tekrarı). Doluysa doğrulama gerekir. */
  confirmInputLabel?: string;
  inputType?: "password" | "text";
  minLength?: number;
  placeholder?: string;
};

type AlertRequest = AlertOptions & { kind: "alert"; resolve: () => void };
type ConfirmRequest = ConfirmOptions & { kind: "confirm"; resolve: (ok: boolean) => void };
type PromptRequest = PromptOptions & { kind: "prompt"; resolve: (value: string | null) => void };
export type DialogRequest = AlertRequest | ConfirmRequest | PromptRequest;

type Handler = (req: DialogRequest) => void;

let handler: Handler | null = null;

export function registerDialogHandler(next: Handler | null): void {
  handler = next;
}

export function appAlert(messageOrOpts: string | AlertOptions, title?: string): Promise<void> {
  const opts: AlertOptions = typeof messageOrOpts === "string"
    ? { message: messageOrOpts, title }
    : messageOrOpts;
  if (!handler) {
    window.alert(opts.title ? `${opts.title}\n\n${opts.message}` : opts.message);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    handler!({ kind: "alert", ...opts, resolve });
  });
}

export function appConfirm(messageOrOpts: string | ConfirmOptions, title?: string): Promise<boolean> {
  const opts: ConfirmOptions = typeof messageOrOpts === "string"
    ? { message: messageOrOpts, title }
    : messageOrOpts;
  if (!handler) {
    return Promise.resolve(window.confirm(opts.title ? `${opts.title}\n\n${opts.message}` : opts.message));
  }
  return new Promise((resolve) => {
    handler!({ kind: "confirm", ...opts, resolve });
  });
}

export function appPrompt(opts: PromptOptions): Promise<string | null> {
  if (!handler) {
    const p1 = window.prompt(opts.title ? `${opts.title}\n\n${opts.message}` : opts.message);
    if (p1 === null) return Promise.resolve(null);
    if (opts.minLength && p1.length < opts.minLength) {
      window.alert(`En az ${opts.minLength} karakter girin.`);
      return Promise.resolve(null);
    }
    if (opts.confirmInputLabel) {
      const p2 = window.prompt(opts.confirmInputLabel);
      if (p2 === null) return Promise.resolve(null);
      if (p1 !== p2) {
        window.alert("Değerler eşleşmiyor.");
        return Promise.resolve(null);
      }
    }
    return Promise.resolve(p1);
  }
  return new Promise((resolve) => {
    handler!({ kind: "prompt", ...opts, resolve });
  });
}
