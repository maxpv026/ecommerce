"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, Loader2, ShieldAlert, ShieldCheck, Upload } from "lucide-react";
import { SURFACE } from "@/components/home/ui";
import { usePackLabel } from "@/lib/hooks/usePackLabel";
import FgasDocumentPicker, { type PickedDocument } from "./FgasDocumentPicker";
import WhatsAppAdminButton from "./WhatsAppAdminButton";

type Status = "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED" | "CANCELLED" | "NONE";

interface Props {
  token: string;
  order: { number: string; status: Status; hasDocument: boolean; documentName: string | null; certificateNumber: string | null; total: number; items: Array<{ name: string; weightKg: number; containerType: string; quantity: number }> };
  buyer: { email: string; company: string; phone: string };
}

const BIG_INPUT = "h-12 w-full rounded-[12px] border border-slate-900/[.16] bg-white px-3.5 font-mono text-[16px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-4 focus:ring-blue-600/15 dark:border-white/[.18] dark:bg-white/[.04] dark:text-white";

/** The upload / status card behind /fgas-upload/<token> (POST /api/fgas-upload/<token>). */
export default function FgasUploadForm({ token, order, buyer }: Props) {
  const t = useTranslations("FgasUploadPage");
  const tProof = useTranslations("FgasProof");
  const format = useFormatter();
  const packLabel = usePackLabel();
  const [doc, setDoc] = useState<PickedDocument | null>(null);
  const [number, setNumber] = useState(order.certificateNumber ?? "");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canUpload = order.status === "PENDING_VERIFICATION" || order.status === "REJECTED";
  const waMessage = tProof("waOrderMessage", { order: order.number, company: buyer.company || "—", email: buyer.email || "—", phone: buyer.phone || "—" });

  const submit = async () => {
    if (!doc) {
      setError(t("errorNoFile"));
      return;
    }
    setSending(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("fgasDocument", doc.file, doc.file.name);
      if (number.trim()) form.append("certificateNumber", number.trim());
      const res = await fetch(`/api/fgas-upload/${token}`, { method: "POST", body: form });
      const json = (await res.json().catch(() => ({ ok: false, code: res.status === 413 ? "FGAS_FILE_TOO_LARGE" : "FAILED" }))) as { ok: boolean; code?: string };
      if (!json.ok) {
        setError(json.code === "FGAS_FILE_TOO_LARGE" ? tProof("errorSizePdf") : json.code === "FGAS_FILE_UNSUPPORTED" || json.code === "FGAS_FILE_CORRUPT" ? tProof("errorType") : json.code === "RATE_LIMITED" ? t("errorRateLimited") : t("errorGeneric"));
        return;
      }
      setSent(true);
    } catch {
      setError(t("errorGeneric"));
    } finally {
      setSending(false);
    }
  };

  const banner =
    sent || (order.status === "PENDING_VERIFICATION" && order.hasDocument)
      ? { tone: "border-amber-500/40 bg-amber-500/[.07]", icon: <ShieldCheck size={24} className="flex-none text-amber-600" />, title: t("statusPending"), body: sent ? t("sent") : t("statusPendingBody") }
      : order.status === "REJECTED"
        ? { tone: "border-red-500/40 bg-red-500/[.06]", icon: <ShieldAlert size={24} className="flex-none text-red-600" />, title: t("statusRejected"), body: t("statusRejectedBody") }
        : order.status === "VERIFIED"
          ? { tone: "border-emerald-500/40 bg-emerald-500/[.07]", icon: <CheckCircle2 size={24} className="flex-none text-emerald-600" />, title: t("statusVerified"), body: t("statusVerifiedBody") }
          : order.status === "CANCELLED"
            ? { tone: "border-slate-400/40 bg-slate-500/[.06]", icon: <ShieldAlert size={24} className="flex-none text-slate-500" />, title: t("statusCancelled"), body: t("statusCancelledBody") }
            : order.status === "NONE"
              ? { tone: "border-emerald-500/40 bg-emerald-500/[.07]", icon: <CheckCircle2 size={24} className="flex-none text-emerald-600" />, title: t("statusNotNeeded"), body: t("statusNotNeededBody") }
              : { tone: "border-amber-500/40 bg-amber-500/[.07]", icon: <ShieldCheck size={24} className="flex-none text-amber-600" />, title: t("statusWaiting"), body: t("statusWaitingBody") };

  return (
    <main className="mx-auto max-w-2xl px-4 pb-28 pt-6 sm:px-8 md:pt-10" data-fgas-upload-page={order.status}>
      <h1 className="m-0 text-[28px] font-semibold leading-[1.15] tracking-[-.035em] sm:text-[32px]">{t("title", { order: order.number })}</h1>
      <div className={`mt-5 flex items-start gap-3 rounded-[16px] border-2 p-4 ${banner.tone}`} data-fgas-upload-status>
        {banner.icon}
        <div className="min-w-0">
          <p className="m-0 text-[17px] font-semibold leading-snug">{banner.title}</p>
          <p className="m-0 mt-1 text-[15px] leading-[1.55] text-slate-700 dark:text-slate-200">{banner.body}</p>
        </div>
      </div>

      {canUpload && !sent && (
        <section className={`${SURFACE} mt-5 p-5`} data-fgas-upload-form>
          <h2 className="m-0 text-[17px] font-semibold">{tProof("title")}</h2>
          <p className="m-0 mt-1.5 text-[14.5px] leading-[1.55] text-slate-600 dark:text-slate-300">{tProof("lead")}</p>
          <div className="mt-4">
            <FgasDocumentPicker value={doc} onChange={(d) => { setDoc(d); setError(null); }} disabled={sending} />
          </div>
          <label className="mt-4 block">
            <span className="mb-1.5 block text-[14px] font-semibold text-slate-700 dark:text-slate-200">{tProof("numberLabel")}</span>
            <input value={number} onChange={(e) => setNumber(e.target.value.slice(0, 80))} placeholder={tProof("numberPlaceholder")} className={BIG_INPUT} data-fgas-number data-clarity-mask="true" />
          </label>
          {error && <p role="alert" className="m-0 mt-3 text-[14px] font-semibold text-red-700 dark:text-red-400" data-fgas-upload-error>{error}</p>}
          <button type="button" onClick={submit} disabled={sending} className="mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-blue-700 px-5 text-[16px] font-semibold text-white hover:bg-blue-800 disabled:opacity-60" data-fgas-upload-submit>
            {sending ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} strokeWidth={2.2} />}
            {sending ? t("sending") : t("submit")}
          </button>
          <div className="mt-5">
            <WhatsAppAdminButton message={waMessage} location="fgas_upload_whatsapp" />
          </div>
        </section>
      )}

      <section className={`${SURFACE} mt-5 p-5`} data-fgas-upload-order>
        <h2 className="m-0 text-[14px] font-semibold uppercase tracking-[.07em] text-slate-500 dark:text-ink-muted">{t("orderTitle")}</h2>
        <ul className="m-0 mt-2 list-none p-0">
          {order.items.map((i, n) => (
            <li key={n} className="flex justify-between gap-3 py-1.5 text-[15px]">
              <span className="min-w-0">{i.name} · {packLabel(i.weightKg, i.containerType, true)}</span>
              <span className="font-semibold tabular-nums">× {i.quantity}</span>
            </li>
          ))}
        </ul>
        <p className="m-0 mt-2 flex justify-between border-t border-slate-900/[.08] pt-2 text-[15px] font-semibold dark:border-white/[.08]">
          <span>{t("total")}</span>
          <span className="tabular-nums">{format.number(order.total, { style: "currency", currency: "EUR" })}</span>
        </p>
      </section>
    </main>
  );
}
