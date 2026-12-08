// Platby dárkových voucherů kartou (s275): ručky /api/engine/admin/voucher-payments.
// Seznam vidí vedení, vrátit peníze (Comgate refund) může jen majitel.
import { ApiError, makeApiFetch } from '../../lib/apiFetch'
import { API_URL } from '../../lib/config'
import { getToken } from '../../services/auth'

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

// ── s329: tištěné vouchery ────────────────────────────────────────────────────────────
/** email = PDF e-mailem; handover = tištěný předán hned v salonu (jen salon) */
export type VoucherDelivery = 'email' | 'pickup' | 'packeta' | 'handover'
export type FulfillmentStatus = 'new' | 'printed' | 'ready' | 'shipped' | 'done' | 'cancelled'
export type FulfillmentAction = 'printed' | 'ready' | 'shipped' | 'done'
export type FulfillmentMailKind = 'paid' | 'ready' | 'shipped'

/** Doplatky — stejné jako na serveru (strapi voucher-payments-core.ts DELIVERY_SURCHARGE). Cenu počítá server. */
export const DELIVERY_SURCHARGE: Record<VoucherDelivery, number> = { email: 0, pickup: 30, packeta: 100, handover: 30 }

export const DELIVERY_LABEL: Record<VoucherDelivery, string> = {
  email: 'E-mailem (PDF)',
  pickup: 'Tištěný – vyzvednutí později',
  packeta: 'Tištěný – Zásilkovna',
  handover: 'Tištěný – předán hned',
}

export const FULFILLMENT_LABEL: Record<FulfillmentStatus, string> = {
  new: 'Nový',
  printed: 'Vytištěný',
  ready: 'Připraven k vyzvednutí',
  shipped: 'Odeslaný',
  done: 'Vyřízeno',
  cancelled: 'Zrušeno (vráceno)',
}

export interface PickupPoint {
  id: string
  name: string
  street: string
  city: string
  zip: string
  country: 'cz'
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
  status: FulfillmentStatus
  recipientName: string | null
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
    invalid_trackingNumber: 'Zadejte číslo zásilky ze Zásilkovny',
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
): Promise<PaperVoucher> =>
  paperApi<PaperVoucher>('POST', `/paper/${encodeURIComponent(documentId)}/${action}`, { trackingNumber })

export const resendPaperMail = async (documentId: string, kind: FulfillmentMailKind): Promise<PaperVoucher> =>
  paperApi<PaperVoucher>('POST', `/paper/${encodeURIComponent(documentId)}/mail`, { kind })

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
  fromName: string
  email: string
  phone: string
  payMethod: SalonPayMethod
  /** s329: forma voucheru */
  delivery: VoucherDelivery
  /** Zásilkovna: příjemce zásilky (jméno a příjmení) a výdejní místo zadané ručně */
  recipientName?: string
  pickupPoint?: { id: string; name: string; street: string }
}

export interface SalonSaleResult {
  /** documentId voucheru — tisk */
  documentId: string
  idVoucher: string
  /** nominál */
  price: number
  surcharge: number
  total: number
  delivery: VoucherDelivery
  serviceName: string | null
  forName: string
  buyerName: string
  email: string | null
  validUntil: string
  mailSent: boolean
  mailError: string | null
}

const salonApi = makeApiFetch(
  '/api/engine/admin',
  {
    unauthorized: 'Přihlaste se znovu',
    invalid_requestId: 'Obnovte prosím stránku a zkuste to znovu',
    invalid_voucherId: 'Vyberte voucher',
    invalid_forName: 'Vyplňte jméno obdarované (aspoň 2 znaky)',
    invalid_fromName: 'Vyplňte jméno kupujícího (aspoň 2 znaky)',
    invalid_email: 'Zadejte platný e-mail (bez diakritiky)',
    invalid_payMethod: 'Vyberte, jak zákazník zaplatil',
    invalid_delivery: 'Vyberte formu voucheru',
    invalid_recipientName: 'Vyplňte jméno a příjmení příjemce zásilky',
    invalid_phone: 'Vyplňte telefon příjemce (aspoň 9 číslic)',
    invalid_pickupPoint: 'Vyplňte číslo (ID) a název výdejního místa',
  },
  (s) => `Chyba ${s}`,
)

export const fetchSalonCatalog = async (): Promise<SalonCatalogItem[]> =>
  (await salonApi<{ items: SalonCatalogItem[] }>('GET', '/vouchers/salon/catalog')).items

export const sellSalonVoucher = async (input: SalonSaleInput): Promise<SalonSaleResult> =>
  salonApi<SalonSaleResult>('POST', '/vouchers/salon', input)
