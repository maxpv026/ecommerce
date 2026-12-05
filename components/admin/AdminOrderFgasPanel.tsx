"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, Download, Eye, Loader2, ShieldCheck, X } from "lucide-react";
import { decideOrderFgas, saveOrderFgasNumber } from "@/lib/actions/adminOrders";
import type { AdminOrderRow } from "@/lib/adminOrders";

/**
 * The order's own F-Gas check (lib/orderFgas) in /admin — the same decision
 * the Telegram buttons make, and they stay in step (both re-render every
 * admin's Telegram copy). The document opens through the authenticated
 * /api/admin/orders/<id>/fgas-document route only.
 */
const STATUS = {
  PENDING_VERIFICATION: { label: "Awaiting F-Gas check", cls: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300" },
  VERIFIED: { label: "F-Gas verified", cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" },
  REJECTED: { label: "F-Gas rejected", cls: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300" },
} as const;

export function FgasStatusBadge({ fgas }: { fgas: AdminOrderRow["fgas"] }) {
  if (!fgas) return null;
  const s = STATUS[fgas.status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[10.5px] font-semibold ${s.cls}`} data-admin-fgas-badge={fgas.status}>
      <ShieldCheck size={11} strokeWidth={2.4} />
      {s.label}
    </span>
  );
}

export default function AdminOrderFgasPanel({ order }: { order: AdminOrderRow }) {
  const fgas = order.fgas;
  const [number, setNumber] = useState(fgas?.certificateNumber ?? "");
  const [pending, start] = useTransition();
  if (!fgas) return null;
  const doc = `/api/admin/orders/${order.id}/fgas-document`;
  const decide = (decision: "approve" | "reject") =>
    start(async () => {
      const r = await decideOrderFgas(order.id, decision);
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });
  const saveNumber = () =>
    start(async () => {
      const r = await saveOrderFgasNumber(order.id, number);
      if (r.ok) toast.success("Certificate number saved.");
      else toast.error(r.error);
    });

  return (
    <section className="mt-4 rounded-[14px] border border-slate-900/[.08] p-3.5 dark:border-white/[.08]" data-admin-fgas-panel={fgas.status}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="m-0 text-[12.5px] font-semibold">F-Gas · EU 2024/573</h4>
        <FgasStatusBadge fgas={fgas} />
        <span className="text-[11.5px] text-slate-500">
          {fgas.method === "ACCOUNT" ? "account certificate" : fgas.method === "UPLOAD" ? "document uploaded at checkout" : "buyer sends it on WhatsApp"}
          {fgas.guest ? " · guest checkout" : ""}
          {fgas.verifiedAt ? ` · decided ${new Date(fgas.verifiedAt).toLocaleString("en-GB")}` : ""}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        {fgas.hasDocument ? (
          <>
            <a href={doc} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-900/[.12] px-3 text-[12px] font-semibold hover:bg-slate-900/[.04] dark:border-white/[.14]" data-admin-fgas-view>
              <Eye size={13} /> View {fgas.documentName ? `“${fgas.documentName}”` : "document"}
            </a>
            <a href={`${doc}?download=1`} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-900/[.12] px-3 text-[12px] font-semibold hover:bg-slate-900/[.04] dark:border-white/[.14]" data-admin-fgas-download>
              <Download size={13} /> Download
            </a>
          </>
        ) : (
          fgas.method !== "ACCOUNT" && <span className="text-[12px] text-slate-500">No document uploaded yet.</span>
        )}
        <label className="ml-auto flex items-end gap-1.5">
          <span className="flex flex-col text-[10.5px] uppercase tracking-[.07em] text-slate-400">
            Certificate no.
            <input value={number} onChange={(e) => setNumber(e.target.value)} maxLength={80} className="mt-0.5 h-8 w-48 rounded-[10px] border border-slate-900/[.12] bg-white px-2 font-mono text-[12px] normal-case tracking-normal text-slate-900 dark:border-white/[.14] dark:bg-white/[.04] dark:text-white" data-admin-fgas-number />
          </span>
          <button type="button" onClick={saveNumber} disabled={pending || number === (fgas.certificateNumber ?? "")} className="h-8 rounded-full border border-slate-900/[.12] px-3 text-[12px] font-semibold disabled:opacity-40 dark:border-white/[.14]">
            Save
          </button>
        </label>
      </div>
      {fgas.status !== "VERIFIED" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => decide("approve")} disabled={pending} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-600 px-4 text-[12.5px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50" data-admin-fgas-approve>
            {pending ? <Loader2 size={13} className="animate-spin" /> : <Check size={14} strokeWidth={2.6} />} Approve F-Gas
          </button>
          {fgas.status === "PENDING_VERIFICATION" && (
            <button type="button" onClick={() => decide("reject")} disabled={pending} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-red-600 px-4 text-[12.5px] font-semibold text-white hover:bg-red-700 disabled:opacity-50" data-admin-fgas-reject>
              <X size={14} strokeWidth={2.6} /> Reject
            </button>
          )}
          <span className="self-center text-[11.5px] text-slate-500">Dispatch and the invoice wait for approval.</span>
        </div>
      )}
    </section>
  );
}
