/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import { useEffect, useId, useRef, useState } from "react";
import { registerDialogHandler, type DialogRequest, type DialogTone } from "./dialogs";

const TONE_STYLES: Record<DialogTone, { bar: string; btn: string }> = {
  info: { bar: "bg-emerald-600", btn: "bg-emerald-600 hover:bg-emerald-500" },
  warning: { bar: "bg-amber-500", btn: "bg-amber-500 hover:bg-amber-400 text-amber-950" },
  danger: { bar: "bg-rose-600", btn: "bg-rose-600 hover:bg-rose-500" },
};

export default function DialogHost() {
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  const current = queue[0] ?? null;
  const titleId = useId();
  const descId = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [promptValue, setPromptValue] = useState("");
  const [promptConfirm, setPromptConfirm] = useState("");
  const [promptError, setPromptError] = useState<string | null>(null);

  useEffect(() => {
    registerDialogHandler((req) => setQueue((q) => [...q, req]));
    return () => registerDialogHandler(null);
  }, []);

  useEffect(() => {
    if (!current) return;
    setPromptValue("");
    setPromptConfirm("");
    setPromptError(null);
    const t = window.setTimeout(() => {
      if (current.kind === "prompt") inputRef.current?.focus();
      else if (current.kind === "confirm") cancelRef.current?.focus();
      else confirmRef.current?.focus();
    }, 0);
    return () => clearTimeout(t);
  }, [current]);

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (current.kind === "prompt") finishPrompt(null);
        else finish(current.kind === "confirm" ? false : undefined);
      } else if (e.key === "Enter" && !(e.target instanceof HTMLTextAreaElement)) {
        if (current.kind === "prompt") {
          e.preventDefault();
          submitPrompt();
        } else if (!(e.target instanceof HTMLInputElement)) {
          e.preventDefault();
          finish(current.kind === "confirm" ? true : undefined);
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);

    function finish(ok?: boolean) {
      const req = current;
      setQueue((q) => q.slice(1));
      if (req.kind === "alert") req.resolve();
      else if (req.kind === "confirm") req.resolve(!!ok);
    }

    function finishPrompt(value: string | null) {
      const req = current;
      setQueue((q) => q.slice(1));
      if (req.kind === "prompt") req.resolve(value);
    }

    function submitPrompt() {
      if (current.kind !== "prompt") return;
      const v = promptValue;
      const min = current.minLength ?? 0;
      if (min > 0 && v.length < min) {
        setPromptError(`En az ${min} karakter girin.`);
        return;
      }
      if (!v && min > 0) {
        setPromptError("Bu alan zorunludur.");
        return;
      }
      if (current.confirmInputLabel && v !== promptConfirm) {
        setPromptError("Değerler eşleşmiyor.");
        return;
      }
      finishPrompt(v);
    }
  }, [current, promptValue, promptConfirm]);

  if (!current) return null;

  const tone = current.tone ?? (current.kind === "confirm" ? "warning" : current.kind === "prompt" ? "warning" : "info");
  const styles = TONE_STYLES[tone];
  const title =
    current.title ??
    (current.kind === "confirm" ? "Onay" : current.kind === "prompt" ? "Giriş" : "Bilgi");

  const close = (ok?: boolean) => {
    const req = current;
    setQueue((q) => q.slice(1));
    if (req.kind === "alert") req.resolve();
    else if (req.kind === "confirm") req.resolve(!!ok);
    else req.resolve(null);
  };

  const submitPromptClick = () => {
    if (current.kind !== "prompt") return;
    const v = promptValue;
    const min = current.minLength ?? 0;
    if (min > 0 && v.length < min) {
      setPromptError(`En az ${min} karakter girin.`);
      return;
    }
    if (current.confirmInputLabel && v !== promptConfirm) {
      setPromptError("Değerler eşleşmiyor.");
      return;
    }
    const req = current;
    setQueue((q) => q.slice(1));
    req.resolve(v);
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && current.kind === "alert") close();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
      >
        <div className={`h-1.5 ${styles.bar}`} />
        <div className="p-5 space-y-3">
          <h2 id={titleId} className="text-base font-black text-slate-900 dark:text-white">
            {title}
          </h2>
          <p id={descId} className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
            {current.message}
          </p>

          {current.kind === "prompt" && (
            <div className="space-y-3 pt-1">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                  {current.inputLabel ?? "Değer"}
                </span>
                <input
                  ref={inputRef}
                  type={current.inputType ?? "password"}
                  value={promptValue}
                  onChange={(e) => {
                    setPromptValue(e.target.value);
                    setPromptError(null);
                  }}
                  placeholder={current.placeholder}
                  autoComplete="new-password"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </label>
              {current.confirmInputLabel && (
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                    {current.confirmInputLabel}
                  </span>
                  <input
                    type={current.inputType ?? "password"}
                    value={promptConfirm}
                    onChange={(e) => {
                      setPromptConfirm(e.target.value);
                      setPromptError(null);
                    }}
                    autoComplete="new-password"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </label>
              )}
              {promptError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{promptError}</p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            {(current.kind === "confirm" || current.kind === "prompt") && (
              <button
                ref={cancelRef}
                type="button"
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                onClick={() => close(false)}
              >
                {current.cancelLabel ?? "Vazgeç"}
              </button>
            )}
            <button
              ref={confirmRef}
              type="button"
              className={`px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer ${styles.btn}`}
              onClick={() => {
                if (current.kind === "prompt") submitPromptClick();
                else close(true);
              }}
            >
              {current.confirmLabel ??
                (current.kind === "confirm" ? "Onayla" : current.kind === "prompt" ? "Tamam" : "Tamam")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
