// Platby dárkových voucherů kartou (s275): ručky /api/engine/admin/voucher-payments.
// Seznam vidí vedení, vrátit peníze (Comgate refund) může jen majitel.
import { ApiError, makeApiFetch } from '../../lib/apiFetch'
import { API_URL } from '../../lib/config'
import { sendVoucherConfirmation } from '../../lib/campaignApi'
import { getToken } from '../../services/auth'
import type { EetVisitState } from '../../lib/eet'
import { ymdPrague } from '../../utils/date'

export type CardPaymentStatus = 'pending' | 'paid' | 'cancelled' | 'refunded'

export const CARD_STATUS_LABEL: Record<CardPaymentStatus, string> = {
  pending: 'Čeká na platbu',
  paid: 'Zaplaceno',
  cancelled: 'Nezaplaceno',
  refunded: 'Vráceno',
}

export interface CardPayment {
  id: string
  idVoucher: string
  catalogId: string
  serviceName: string | null
  /** nominál voucheru */
  price: number
  /** s329: doplatek za tištěný voucher; celkem zaplaceno = total */
  surcharge?: number
  /** s331: rozpad doplatku — tisk a obálka / doprava */
  paperFee?: number
  deliveryFee?: number
  total?: number
  delivery?: VoucherDelivery
  fulfillmentStatus?: FulfillmentStatus | null
  /** kolik se vrátilo (po vrácení) */
  refundAmount?: number | null
  /** kolik by se vrátilo teď — po odeslání / vydání bez doplatku */
  refundNow?: number
  surchargeKept?: number
  email: string
  buyerName: string
  forName: string
  status: CardPaymentStatus
  method: string | null
  test: boolean
  createdAt: string
  paidAt: string | null
  cancelledAt: string | null
  refundedAt: string | null
  refundedBy: string | null
  mailSentAt: string | null
  mailError: string | null
  failReason: string | null
  voucherUsed: boolean
  canRefund: boolean
}

const CODE_MESSAGES: Record<string, string> = {
  owner_only: 'Peníze může vrátit jen majitel',
  not_found: 'Platba nenalezena',
  payments_not_configured: 'Platby kartou nejsou na serveru nastavené (Comgate)',
  already_refunded: 'Peníze už byly vráceny',
  not_paid: 'Platba není zaplacená — není co vracet',
  voucher_used: 'Voucher už byl využit při návštěvě — peníze vrátit nejde',
  amount_changed: 'Částka k vrácení se mezitím změnila — obnovte seznam a zkuste znovu',
}

const api = makeApiFetch('/api/engine/admin', CODE_MESSAGES, (s) => `Chyba ${s}`)

export const fetchCardPayments = async (
  days = 90,
): Promise<{ items: CardPayment[]; configured: boolean }> =>
  api('GET', `/voucher-payments?days=${days}`)

/** `expectAmount` = částka z potvrzení: když se mezitím změnil stav zakázky, server nevrátí jinou. */
export const refundCardPayment = async (id: string, expectAmount?: number): Promise<void> => {
  await api('POST', `/voucher-payments/${encodeURIComponent(id)}/refund`, { expectAmount: expectAmount ?? null })
}

/** Platnost = 6 měsíců od zaplacení, „dd.MM.yyyy“ (zrcadlo validUntilOf ve voucher-payments-core.ts). */
export const voucherValidUntil = (paidAt: string): string => {
  const [y, m, d] = ymdPrague(paidAt).split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m + 6, 0)).getUTCDate()
  const target = new Date(Date.UTC(y, m - 1 + 6, Math.min(d, lastDay)))
  return target.toISOString().slice(0, 10).split('-').reverse().join('.')
}

/** PDF e-mailem jde znovu poslat jen k zaplacenému, nevyužitému voucheru (tištěné mají vlastní frontu). */
export const canResendPdf = (p: CardPayment): boolean =>
  p.status === 'paid' && Boolean(p.paidAt) && !p.voucherUsed && (!p.delivery || p.delivery === 'email')

/** Stejný e-mail s PDF jako po zaplacení; server u platby sám doplní „e-mail odešel“. */
export const resendVoucherPdf = (p: CardPayment, email: string): Promise<void> =>
  sendVoucherConfirmation({
    email,
    // v objednávkách z webu může být místo jména e-mail — do oslovení nepatří
    buyerName: p.buyerName.includes('@') ? '' : p.buyerName,
    recipientName: p.forName || '-',
    voucherId: p.idVoucher,
    validUntil: voucherValidUntil(p.paidAt || p.createdAt),
    serviceName: p.serviceName || undefined,
    attachPdfSum: p.price,
  })

// ── s329 / s331: tištěné vouchery ─────────────────────────────────────────────────────
/** email = PDF e-mailem; ostatní = tištěný + doprava; handover = předán hned v salonu (jen salon) */
export type VoucherDelivery = 'email' | 'pickup' | 'post' | 'post_registered' | 'alzabox' | 'handover'
export type PaperDelivery = Exclude<VoucherDelivery, 'email'>
export type FulfillmentStatus = 'new' | 'printed' | 'ready' | 'shipped' | 'done' | 'cancelled'
export type FulfillmentAction = 'printed' | 'ready' | 'shipped' | 'done' | 'resend'
export type FulfillmentMailKind = 'paid' | 'ready' | 'shipped'

/** Ceny — stejné jako na serveru (strapi voucher-payments-core.ts PAPER_FEE / DELIVERY_FEE). Částku počítá server. */
export const PAPER_FEE = 30
export const DELIVERY_FEE: Record<PaperDelivery, number> = {
  handover: 0,
  pickup: 0,
  post: 36,
  post_registered: 88,
  alzabox: 54,
}
export const surchargeOf = (d: VoucherDelivery) => (d === 'email' ? 0 : PAPER_FEE + DELIVERY_FEE[d])
/** Pošta (adresa povinná). */
export const isPostal = (d: VoucherDelivery | string) => d === 'post' || d === 'post_registered'
/** „Odesláno“ s povinným číslem zásilky (u AlzaBoxu nepovinné). */
export const isTracked = (d: VoucherDelivery | string) => d === 'post_registered'
/** Odesílané (krok „Odesláno“). */
export const isShipped = (d: VoucherDelivery | string) => isPostal(d) || d === 'alzabox'

export const DELIVERY_LABEL: Record<VoucherDelivery, string> = {
  email: 'E-mailem (PDF)',
  handover: 'Tištěný – předán hned',
  pickup: 'Tištěný – vyzvednutí později',
  post: 'Tištěný – pošta obyčejně',
  post_registered: 'Tištěný – pošta doporučeně',
  alzabox: 'Tištěný – AlzaBox',
}

/** Krátký název dopravy (formulář salonu, souhrn). */
export const DELIVERY_SHORT: Record<PaperDelivery, string> = {
  handover: 'Předán hned',
  pickup: 'Vyzvedne později',
  post: 'Česká pošta – obyčejné psaní',
  post_registered: 'Česká pošta – doporučené psaní',
  alzabox: 'AlzaBox',
}

export const FULFILLMENT_LABEL: Record<FulfillmentStatus, string> = {
  new: 'Nový',
  printed: 'Vytištěný',
  ready: 'Připraven k vyzvednutí',
  shipped: 'Odeslaný',
  done: 'Vyřízeno',
  cancelled: 'Zrušeno (vráceno)',
}

/** AlzaBox: název nebo adresa boxu (zadané ručně) */
export interface PickupPoint {
  name: string
}

export interface PaperHistoryEntry {
  at: string
  by: string
  /** s347: 'tracking' = číslo zásilky doplněné po „Odesláno“ */
  action: FulfillmentAction | 'tracking'
  tracking?: string
  note?: string
}

export interface PaperVoucher {
  documentId: string
  idVoucher: string
  sum: number
  serviceName: string | null
  forName: string
  buyerName: string
  email: string | null
  phone: string | null
  delivery: VoucherDelivery
  surcharge: number
  /** s331 */
  paperFee?: number
  deliveryFee?: number
  status: FulfillmentStatus
  recipientName: string | null
  /** s331: adresa pro Českou poštu */
  address?: { street: string; city: string; zip: string } | null
  addressLine?: string
  pickupPoint: PickupPoint | null
  pickupPointLine: string
  trackingNumber: string | null
  trackingUrl: string | null
  datePay: string | null
  validUntil: string | null
  source: 'web' | 'salon'
  printedAt: string | null
  printedBy: string | null
  readyAt: string | null
  shippedAt: string | null
  shippedBy: string | null
  doneAt: string | null
  doneBy: string | null
  cancelledAt: string | null
  paidMailSentAt: string | null
  readyMailSentAt: string | null
  shippedMailSentAt: string | null
  mailError: string | null
  /** s331: kroky zakázky (kdo, kdy) — i „Odeslat znovu“ */
  history?: PaperHistoryEntry[]
  paymentStatus: string | null
  used: boolean
  /** je tisková šablona (500/1000/1500/2000 nebo služba) */
  printable: boolean
}

const paperApi = makeApiFetch(
  '/api/engine/admin/vouchers',
  {
    unauthorized: 'Přihlaste se znovu',
    not_found: 'Voucher nenalezen',
    stale: 'Někdo to mezitím už udělal — seznam se obnovil',
    invalid_trackingNumber: 'Zadejte číslo zásilky (Česká pošta: např. RR123456789CZ)',
    mail_not_needed: 'Tento e-mail už odešel',
  },
  (s) => `Chyba ${s}`,
)

export const fetchPaperVouchers = async (): Promise<PaperVoucher[]> =>
  (await paperApi<{ items: PaperVoucher[] }>('GET', '/paper')).items

export const paperVoucherAction = async (
  documentId: string,
  action: FulfillmentAction,
  trackingNumber?: string,
  note?: string,
): Promise<PaperVoucher> =>
  paperApi<PaperVoucher>('POST', `/paper/${encodeURIComponent(documentId)}/${action}`, { trackingNumber, note })

/** s347: u „odesláno“ jde poslat i číslo zásilky (doplní / opraví ho, než e-mail odejde). */
export const resendPaperMail = async (
  documentId: string,
  kind: FulfillmentMailKind,
  trackingNumber?: string,
): Promise<PaperVoucher> =>
  paperApi<PaperVoucher>('POST', `/paper/${encodeURIComponent(documentId)}/mail`, { kind, trackingNumber })

/**
 * PDF A4 k tisku do nové karty. Okno se otevírá hned při kliknutí (`win` z `window.open('')`),
 * jinak by ho prohlížeč po čekání na server zablokoval; při chybě se zavře.
 */
export const openVoucherPrint = async (documentId: string, win: Window | null): Promise<void> => {
  try {
    const res = await fetch(`${API_URL}/api/engine/admin/vouchers/${encodeURIComponent(documentId)}/print`, {
      headers: { Authorization: `Bearer ${getToken() || ''}` },
      cache: 'no-store',
    })
    if (!res.ok) {
      const json = await res.json().catch(() => null)
      throw new ApiError(res.status, json?.error?.code || 'internal', json?.error?.message || `Chyba ${res.status}`)
    }
    const url = URL.createObjectURL(await res.blob())
    if (win && !win.closed) win.location.href = url
    else window.open(url, '_blank')
  } catch (e) {
    win?.close()
    throw e
  }
}

// ── s328: prodej voucheru v salonu (vedení + administrátor) ─────────────────────────
export interface SalonCatalogItem {
  /** `castka-1000` | `sluzba-<documentId>` — stejné jako na webu */
  id: string
  kind: 'castka' | 'sluzba'
  price: number
  serviceName: string | null
}

export type SalonPayMethod = 'card' | 'cash'

export interface SalonSaleInput {
  /** Stejný klíč při opakování → server nevytvoří druhý voucher, jen dopošle e-mail. */
  requestId: string
  voucherId: string
  forName: string
  /** s331: nepovinné */
  fromName: string
  email: string
  phone: string
  payMethod: SalonPayMethod
  /** s331: forma a doprava zvlášť (server bere i starý tvar jen s `delivery`) */
  form: 'email' | 'paper'
  delivery?: PaperDelivery
  /** Pošta / AlzaBox: adresát / příjemce (jméno a příjmení) */
  recipientName?: string
  addressStreet?: string
  addressCity?: string
  addressZip?: string
  /** AlzaBox: název nebo adresa boxu */
  pickupPoint?: { name: string }
}

export interface SalonSaleResult {
  /** documentId voucheru — tisk */
  documentId: string
  idVoucher: string
  /** nominál */
  price: number
  surcharge: number
  paperFee?: number
  deliveryFee?: number
  total: number
  delivery: VoucherDelivery
  serviceName: string | null
  forName: string
  buyerName: string | null
  email: string | null
  validUntil: string
  mailSent: boolean
  mailError: string | null
  /** EET 2.0: null = na serveru vypnuté */
  eet?: EetVisitState | null
}

const salonApi = makeApiFetch(
  '/api/engine/admin',
  {
    unauthorized: 'Přihlaste se znovu',
    invalid_requestId: 'Obnovte prosím stránku a zkuste to znovu',
    invalid_voucherId: 'Vyberte voucher',
    invalid_forName: 'Vyplňte jméno obdarované (aspoň 2 znaky)',
    invalid_fromName: 'Jméno kupujícího — aspoň 2 znaky, nebo nechte prázdné',
    invalid_form: 'Vyberte formu voucheru',
    invalid_addressStreet: 'Vyplňte ulici a číslo popisné',
    invalid_addressCity: 'Vyplňte město',
    invalid_addressZip: 'PSČ má 5 číslic',
    invalid_email: 'Zadejte platný e-mail (bez diakritiky)',
    invalid_payMethod: 'Vyberte, jak zákazník zaplatil',
    invalid_delivery: 'Vyberte dopravu tištěného voucheru',
    invalid_recipientName: 'Vyplňte jméno a příjmení adresáta / příjemce',
    invalid_phone: 'Vyplňte telefon příjemce (aspoň 9 číslic)',
    invalid_pickupPoint: 'Vyplňte název nebo adresu AlzaBoxu',
  },
  (s) => `Chyba ${s}`,
)

export const fetchSalonCatalog = async (): Promise<SalonCatalogItem[]> =>
  (await salonApi<{ items: SalonCatalogItem[] }>('GET', '/vouchers/salon/catalog')).items

export const sellSalonVoucher = async (input: SalonSaleInput): Promise<SalonSaleResult> =>
  salonApi<SalonSaleResult>('POST', '/vouchers/salon', input)
