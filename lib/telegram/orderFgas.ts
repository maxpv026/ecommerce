import "server-only";

import prisma from "@/lib/prisma";
import { orderBreakdown } from "@/lib/orderTotals";
import { linkUrl } from "@/lib/orderFgas";
import { botToken, editMessage, editMessageCaption, esc, fitCaption, sendDocument, sendMessage, sendPhoto, type InlineKeyboard } from "@/lib/telegram/api";
import { recipients } from "@/lib/telegram/alerts";
import { adminLink, eur, fgasCard } from "@/lib/telegram/cards";

/**
 * Telegram side of F-Gas verification — the file itself (sendPhoto for an
 * image, sendDocument for a PDF; multipart, no public URL), a short caption
 * and ✅ / ❌ buttons right under it, to every admin chat that takes F-Gas
 * alerts (lib/telegram/alerts recipients("fgas")).
 *
 * Callback data: `fgas:approve|reject:order|user:<id>` (≤ 64 bytes with a
 * cuid). lib/telegram/bot handles them; every copy of the message (one per
 * admin chat, remembered in TelegramMessageRef) is then re-rendered from the
 * database, so all admins see the decision and nobody taps a stale button.
 */

const KIND = { orderMedia: "fgas-order:media", orderText: "fgas-order:text", userMedia: "fgas-user:media", userText: "fgas-user:text" } as const;
const kyiv = (d: Date) => new Intl.DateTimeFormat("uk-UA", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Kyiv" }).format(d);
const waDigits = (phone: string | null | undefined) => {
  const digits = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  return digits.length >= 8 ? digits : null;
};

export interface FgasFileForTelegram {
  bytes: Uint8Array;
  contentType: string;
  name: string;
}

// ── Orders ──

async function loadOrder(orderId: string) {
  return prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      orderNumber: true,
      totalAmount: true, vatRate: true, shippingAmount: true, vatTreatment: true, vatCheck: true,
      paymentStatus: true,
      fgasVerificationStatus: true,
      fgasVerificationMethod: true,
      fgasCertificateNumber: true,
      fgasCertificateName: true,
      fgasVerifiedAt: true,
      fgasVerifiedBy: true,
      fgasUploadToken: true,
      shippingAddress: true,
      user: { select: { name: true, email: true, companyName: true, vatNumber: true, phone: true, emailVerified: true, locale: true } },
      address: { select: { phone: true } },
      items: { select: { quantity: true, priceAtPurchase: true, taxInclusive: true, depositAtPurchase: true, product: { select: { name: true, weightKg: true } } } },
    },
  });
}
type Loaded = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;

async function decidedBy(id: string | null): Promise<string> {
  if (!id) return "";
  const u = await prisma.user.findUnique({ where: { id }, select: { name: true, email: true } }).catch(() => null);
  return u ? ` · ${esc(u.name ?? u.email ?? "")}` : "";
}

/** The caption (and the text message, when there is no file) for one order. */
export async function orderFgasCard(orderId: string): Promise<{ text: string; keyboard: InlineKeyboard; order: Loaded } | null> {
  const o = await loadOrder(orderId);
  if (!o) return null;
  const phone = o.user.phone ?? o.address?.phone ?? null;
  const wa = waDigits(phone);
  const b = orderBreakdown(
    o.items.map((i) => ({ priceAtPurchase: Number(i.priceAtPurchase), quantity: i.quantity, depositAtPurchase: Number(i.depositAtPurchase), taxInclusive: i.taxInclusive })),
    Number(o.totalAmount),
    { vatRate: o.vatRate, shippingAmount: o.shippingAmount }
  );
  const status = o.fgasVerificationStatus;
  const when = o.fgasVerifiedAt ? kyiv(o.fgasVerifiedAt) : "";
  const statusLine =
    status === "VERIFIED"
      ? `✅ <b>F-Gas ПІДТВЕРДЖЕНО</b> · ${when}${await decidedBy(o.fgasVerifiedBy)}`
      : status === "REJECTED"
        ? `❌ <b>F-Gas ВІДХИЛЕНО</b> · ${when}${await decidedBy(o.fgasVerifiedBy)}`
        : "⏳ <b>Очікує перевірки F-Gas</b>";
  const reupload = status === "REJECTED" && o.fgasUploadToken ? linkUrl(o.fgasUploadToken, o.user.locale) : null;
  const lines = [
    `🛡 <b>F-Gas · Замовлення ${esc(o.orderNumber)}</b>${o.user.emailVerified ? "" : " · гість"}`,
    `👤 ${esc(o.user.name ?? "—")}`,
    `🏢 ${esc(o.user.companyName ?? "—")}${o.user.vatNumber ? ` · ПДВ <code>${esc(o.user.vatNumber)}</code>` : ""}`,
    `📞 ${phone ? esc(phone) : "—"}${wa ? ` · <a href="https://wa.me/${wa}">WhatsApp</a>` : ""}`,
    `✉️ ${esc(o.user.email ?? "—")}`,
    ...o.items.map((i) => ` • ${esc(i.product.name)} ${i.product.weightKg} кг × <b>${i.quantity}</b>`),
    `💶 Разом: <b>${eur(b.total)}</b> (без ПДВ ${eur(b.total - b.vat)})`,
    b.deliverySeparate ? "🚚 ADR-доставка не входить у суму — оплачується окремо за тарифами перевізника" : "",
    `📄 № сертифіката: ${o.fgasCertificateNumber ? `<code>${esc(o.fgasCertificateNumber)}</code>` : "—"}`,
    o.fgasVerificationMethod === "WHATSAPP" && !o.fgasCertificateName ? "📲 Клієнт надішле документ у WhatsApp / менеджеру" : o.fgasCertificateName ? `📎 ${esc(o.fgasCertificateName)}` : "",
    o.paymentStatus === "FAILED" ? "🚫 Замовлення скасовано" : "",
    "",
    statusLine,
    ...(reupload ? [`🔁 Повторне завантаження: ${esc(reupload)}`] : []),
  ].filter((line, i, all) => line !== "" || (i > 0 && all[i - 1] !== ""));

  const keyboard: InlineKeyboard = [];
  if (status === "PENDING_VERIFICATION" && o.paymentStatus !== "FAILED") {
    keyboard.push([
      { text: "✅ Підтвердити F-Gas", callback_data: `fgas:approve:order:${o.id}` },
      { text: "❌ Відхилити", callback_data: `fgas:reject:order:${o.id}` },
    ]);
  }
  if (wa) keyboard.push([{ text: "💬 WhatsApp клієнта", url: `https://wa.me/${wa}` }]);
  const admin = adminLink(`/admin/orders?q=${encodeURIComponent(o.orderNumber)}`);
  if (admin) keyboard.push([{ text: "🌐 Замовлення в адмінці", url: admin }]);
  return { text: lines.join("\n"), keyboard, order: o };
}

async function deliver(kinds: { media: string; text: string }, refId: string, card: { text: string; keyboard: InlineKeyboard }, file: FgasFileForTelegram | null, label: string) {
  const out = { sent: 0 };
  if (!botToken()) return out;
  const refs: Array<{ chatId: string; messageId: number; kind: string; refId: string }> = [];
  for (const chatId of await recipients("fgas").catch(() => [] as string[])) {
    try {
      if (file) {
        const { caption, overflow } = fitCaption(card.text);
        const isImage = file.contentType.startsWith("image/");
        const input = { bytes: file.bytes, filename: file.name, contentType: file.contentType };
        // A photo Telegram can't take (size / dimensions) still goes, as a document.
        let r = isImage ? await sendPhoto(chatId, input, caption, card.keyboard) : await sendDocument(chatId, input, caption, card.keyboard);
        if (!r.ok && isImage) r = await sendDocument(chatId, input, caption, card.keyboard);
        if (!r.ok) {
          console.warn(`[telegram] ${label} → ${chatId}: ${r.detail}`);
          continue;
        }
        refs.push({ chatId, messageId: r.result.message_id, kind: kinds.media, refId });
        if (overflow) await sendMessage(chatId, overflow, { replyTo: r.result.message_id });
      } else {
        const r = await sendMessage(chatId, card.text, { keyboard: card.keyboard });
        if (!r.ok) {
          console.warn(`[telegram] ${label} → ${chatId}: ${r.detail}`);
          continue;
        }
        refs.push({ chatId, messageId: r.result.message_id, kind: kinds.text, refId });
      }
      out.sent += 1;
    } catch (error) {
      console.error(`[telegram] ${label} → ${chatId} failed:`, error);
    }
  }
  if (refs.length) await prisma.telegramMessageRef.createMany({ data: refs, skipDuplicates: true }).catch((error) => console.error("[telegram] could not remember F-Gas messages:", error));
  return out;
}

/** A new or replaced document (or a "will send on WhatsApp" order): the file + card + buttons. Never throws. */
export async function alertOrderFgas(orderId: string, file: FgasFileForTelegram | null) {
  try {
    const card = await orderFgasCard(orderId);
    if (!card) return { sent: 0 };
    return await deliver({ media: KIND.orderMedia, text: KIND.orderText }, orderId, card, file, `fgas order ${orderId}`);
  } catch (error) {
    console.error(`[telegram] F-Gas order alert ${orderId} failed:`, error);
    return { sent: 0 };
  }
}

async function refresh(kinds: { media: string; text: string }, refId: string, card: { text: string; keyboard: InlineKeyboard } | null) {
  if (!card || !botToken()) return;
  const refs = await prisma.telegramMessageRef.findMany({ where: { refId, kind: { in: [kinds.media, kinds.text] } }, select: { chatId: true, messageId: true, kind: true } });
  for (const ref of refs) {
    const r = ref.kind === kinds.media ? await editMessageCaption(ref.chatId, ref.messageId, fitCaption(card.text).caption, card.keyboard) : await editMessage(ref.chatId, ref.messageId, card.text, card.keyboard);
    // "message is not modified" when this copy already shows the decision — fine.
    if (!r.ok && !/not modified/i.test(r.detail)) console.warn(`[telegram] F-Gas refresh ${ref.chatId}/${ref.messageId}: ${r.detail}`);
  }
}

/** Re-renders every admin's copy of this order's F-Gas message from the database. Never throws. */
export async function refreshOrderFgasMessages(orderId: string) {
  try {
    await refresh({ media: KIND.orderMedia, text: KIND.orderText }, orderId, await orderFgasCard(orderId));
  } catch (error) {
    console.error(`[telegram] F-Gas order refresh ${orderId} failed:`, error);
  }
}

// ── Account certificates (profile upload) ──

/** The account-level card (lib/telegram/cards fgasCard) with the one-tap buttons the current status allows. */
export async function userFgasCard(userId: string, heading?: string): Promise<{ text: string; keyboard: InlineKeyboard } | null> {
  const card = await fgasCard(userId, heading);
  if (!card) return null;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { fGasStatus: true, phone: true } });
  const decide: InlineKeyboard[number] = [];
  if (u?.fGasStatus !== "VERIFIED") decide.push({ text: "✅ Підтвердити F-Gas", callback_data: `fgas:approve:user:${userId}` });
  if (u?.fGasStatus !== "REJECTED") decide.push({ text: "❌ Відхилити", callback_data: `fgas:reject:user:${userId}` });
  const wa = waDigits(u?.phone);
  // The card's own buttons, minus the older fv/fr pair the new ones replace.
  const rest = card.keyboard.map((row) => row.filter((b) => !/^(fv|fr):/.test(b.callback_data ?? ""))).filter((row) => row.length > 0);
  return {
    text: `${card.text}\n\nДжерело: <b>Профіль користувача</b>`,
    keyboard: [...(decide.length ? [decide] : []), ...(wa ? [[{ text: "💬 WhatsApp клієнта", url: `https://wa.me/${wa}` }]] : []), ...rest],
  };
}

/** A certificate uploaded in the profile: the file itself, the card and the buttons. Never throws. */
export async function alertUserFgasDocument(userId: string, heading: string, file: FgasFileForTelegram) {
  try {
    const card = await userFgasCard(userId, heading);
    if (!card) return { sent: 0 };
    return await deliver({ media: KIND.userMedia, text: KIND.userText }, userId, card, file, `fgas user ${userId}`);
  } catch (error) {
    console.error(`[telegram] F-Gas user alert ${userId} failed:`, error);
    return { sent: 0 };
  }
}

export async function refreshUserFgasMessages(userId: string) {
  try {
    await refresh({ media: KIND.userMedia, text: KIND.userText }, userId, await userFgasCard(userId));
  } catch (error) {
    console.error(`[telegram] F-Gas user refresh ${userId} failed:`, error);
  }
}
