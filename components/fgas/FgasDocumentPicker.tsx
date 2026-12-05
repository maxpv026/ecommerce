"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Camera, FileText, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { compressImageForUpload } from "@/lib/compressImage";

/**
 * "Take photo or upload F-Gas document" — one big control, readable for
 * anyone: on a phone `accept="image/*,.pdf"` offers the camera directly.
 * Photos are reduced in the browser (lib/compressImage) before they're held
 * for upload; PDFs go as they are (≤ 4 MB). Shows a thumbnail (or the PDF's
 * name) with Replace / Remove. The server checks everything again
 * (lib/orderFgas readOrderFgasFile) — this is for a quick, clear answer.
 */

export const MAX_PDF_BYTES = 4 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export interface PickedDocument {
  file: File;
  /** Object URL for an image thumbnail; null for a PDF. */
  preview: string | null;
  originalBytes: number;
}

export default function FgasDocumentPicker({ value, onChange, disabled = false }: { value: PickedDocument | null; onChange: (doc: PickedDocument | null) => void; disabled?: boolean }) {
  const t = useTranslations("FgasProof");
  const format = useFormatter();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mb = (bytes: number) => (bytes < 1024 * 1024 ? `${format.number(Math.max(1, Math.round(bytes / 1024)))} KB` : `${format.number(bytes / (1024 * 1024), { maximumFractionDigits: 1 })} MB`);

  // The thumbnail's object URL lives as long as it is shown.
  useEffect(() => () => {
    if (value?.preview) URL.revokeObjectURL(value.preview);
  }, [value?.preview]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    const isImage = file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name);
    if (!isPdf && !isImage) return setError(t("errorType"));
    if (isPdf) {
      if (file.size > MAX_PDF_BYTES) return setError(t("errorSizePdf"));
      onChange({ file: file.type ? file : new File([file], file.name, { type: "application/pdf" }), preview: null, originalBytes: file.size });
      return;
    }
    setBusy(true);
    try {
      const ready = await compressImageForUpload(file);
      if (ready.size > MAX_IMAGE_BYTES) return setError(t("errorSizeImage"));
      onChange({ file: ready, preview: URL.createObjectURL(ready), originalBytes: file.size });
    } catch {
      setError(t("errorRead"));
    } finally {
      setBusy(false);
    }
  };

  const open = () => input.current?.click();

  return (
    <div data-fgas-picker>
      <input
        ref={input}
        id={inputId}
        type="file"
        accept="image/*,.pdf,application/pdf"
        className="sr-only"
        disabled={disabled || busy}
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
        data-fgas-file-input
      />
      {value ? (
        <div className="flex items-center gap-3.5 rounded-[16px] border-2 border-emerald-500/40 bg-emerald-500/[.06] p-3" data-fgas-picked={value.file.type}>
          <span className="flex h-16 w-16 flex-none items-center justify-center overflow-hidden rounded-[12px] border border-slate-900/[.08] bg-white dark:border-white/[.1] dark:bg-white/[.04]">
            {value.preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- a local object URL, not an optimisable asset
              <img src={value.preview} alt="" className="h-full w-full object-cover" data-fgas-thumb />
            ) : (
              <FileText size={26} strokeWidth={1.8} className="text-red-600" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 block break-all text-[15px] font-semibold leading-snug" data-fgas-picked-name>{value.file.name}</span>
            <span className="block text-[13px] text-slate-600 dark:text-ink-muted" data-fgas-picked-size>
              {value.originalBytes > value.file.size ? t("compressed", { from: mb(value.originalBytes), to: mb(value.file.size) }) : mb(value.file.size)}
            </span>
          </span>
          <span className="flex flex-none flex-col gap-1.5 sm:flex-row">
            <button type="button" onClick={open} disabled={disabled || busy} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-slate-900/[.14] bg-white px-3.5 text-[13.5px] font-semibold text-slate-800 hover:bg-slate-50 dark:border-white/[.16] dark:bg-white/[.06] dark:text-white" data-fgas-replace>
              <RefreshCw size={14} strokeWidth={2.2} />
              {t("replace")}
            </button>
            <button type="button" onClick={() => onChange(null)} disabled={disabled || busy} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-3 text-[13.5px] font-semibold text-red-700 hover:bg-red-500/10 dark:text-red-400" data-fgas-remove>
              <Trash2 size={14} strokeWidth={2.2} />
              {t("remove")}
            </button>
          </span>
        </div>
      ) : (
        <label
          htmlFor={inputId}
          className={`flex min-h-[88px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[16px] border-2 border-dashed border-blue-600/45 bg-blue-600/[.04] px-4 py-4 text-center transition-colors hover:bg-blue-600/[.08] dark:border-blue-400/45 dark:bg-blue-400/[.06] ${disabled ? "pointer-events-none opacity-50" : ""}`}
          data-fgas-pick
        >
          {busy ? <Loader2 size={26} className="animate-spin text-blue-700 dark:text-blue-300" /> : <Camera size={28} strokeWidth={2} className="text-blue-700 dark:text-blue-300" />}
          <span className="text-[16px] font-semibold leading-snug text-slate-900 dark:text-white">{busy ? t("compressing") : t("pick")}</span>
          <span className="text-[13px] text-slate-600 dark:text-ink-muted">{t("pickHint")}</span>
        </label>
      )}
      {error && (
        <p role="alert" className="m-0 mt-2 text-[13.5px] font-semibold text-red-700 dark:text-red-400" data-fgas-pick-error>
          {error}
        </p>
      )}
    </div>
  );
}
