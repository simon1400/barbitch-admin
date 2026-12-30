// EET 2.0 v administraci. Výpočet částky je zrcadlo strapi/src/utils/eet-core.ts (`visitAmounts`):
// formulář ukazuje, co odejde, ještě před uložením; rozhoduje server. Shodu hlídá .audit-sim/test-eet.
import { kc2 } from '../utils/money'

export type EetReceiptStatus = 'pending' | 'sent' | 'rejected' | 'skipped'

export interface EetReceipt {
  documentId: string
  kind: 'visit' | 'voucher_sale' | 'storno'
  sourceType: 'visit' | 'voucher'
  sourceDocId: string
  label: string
  sourceDate: string | null
  status: EetReceiptStatus
  /** platná tržba zdroje; false = stornovaná nebo nahrazená */
  live: boolean
  poradCis: string
  datTrzby: string
  celkKc: number
  cerpKc: number | null
  urcenoKc: number | null
  payMethod: 'cash' | 'card' | null
  attempts: number
  sentAt: string | null
  pok: string | null
  warnings: { code: number; text: string }[]
  errorCode: number | null
  error: string | null
}

export interface EetVisitState {
  receipt: EetReceipt | null
  /** proč se nic neodesílá: internal | korekce | zero | service_voucher | error */
  reason?: string | null
  /** služby rezervace (jen u GET) — kvůli voucheru na službu */
  services?: unknown
}

export interface EetAmounts {
  celkKc: number
  /** část zaplacená voucherem na částku */
  cerpKc: number
  /** proč nic neodchází */
  reason: 'internal' | 'korekce' | 'zero' | 'service_voucher' | null
}

const hal = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.').replace(/\s/g, ''))
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()

type Service = { base?: string; title?: string; price?: unknown; modifiers?: unknown[] }

const coveredByServiceVoucher = (v: { sum: unknown; serviceName?: string | null }, services: unknown): number => {
  let list: Service[] = []
  try {
    const raw = typeof services === 'string' ? JSON.parse(services) : services
    if (Array.isArray(raw)) list = raw
  } catch {
    // nečitelný snímek služeb → nominál voucheru, stejně jako server
  }
  const item = list.find((s) => norm(s?.base ?? s?.title) === norm(v.serviceName))
  const plain = item && !(Array.isArray(item.modifiers) && item.modifiers.length)
  return plain ? Math.max(hal(v.sum), hal(item.price)) : hal(v.sum)
}

/** Kolik půjde do EET. Spropitné se neodesílá. */
export const visitEetAmounts = (p: {
  staffSalaries: unknown
  salonSalaries: unknown
  internal: boolean
  /** bezplatná korekce — klientka nic neplatí */
  correction: boolean
  korekceStaffOutKc?: unknown
  korekceSalonAdjKc?: unknown
  voucher: { sum: unknown; serviceName?: string | null } | null
  services?: unknown
}): EetAmounts => {
  const none = (reason: EetAmounts['reason']): EetAmounts => ({ celkKc: 0, cerpKc: 0, reason })
  if (p.internal) return none('internal')
  if (p.correction) return none('korekce')
  const received = hal(p.staffSalaries) + hal(p.salonSalaries) + hal(p.korekceStaffOutKc) - hal(p.korekceSalonAdjKc)
  if (received <= 0) return none('zero')
  if (!p.voucher) return { celkKc: received / 100, cerpKc: 0, reason: null }
  if (p.voucher.serviceName) {
    const extra = received - coveredByServiceVoucher(p.voucher, p.services)
    return extra > 0 ? { celkKc: extra / 100, cerpKc: 0, reason: null } : none('service_voucher')
  }
  return { celkKc: received / 100, cerpKc: Math.max(0, Math.min(hal(p.voucher.sum), received)) / 100, reason: null }
}

export const EET_REASON: Record<string, string> = {
  internal: 'interní služba',
  korekce: 'bezplatná korekce',
  zero: 'nic se neplatí',
  service_voucher: 'služba už zaplacena voucherem',
  returned: 'peníze vráceny',
}

export const EET_STATUS_LABEL: Record<EetReceiptStatus, string> = {
  sent: 'EET ✓',
  pending: 'EET ⏳ čeká na odeslání',
  rejected: 'EET ✗ odmítnuto',
  skipped: 'EET: evidováno ručně',
}

/** Jedna věta o tržbě — výsledek prodeje voucheru, detail návštěvy. */
export const eetText = (s: EetVisitState): string => {
  if (s.receipt) return `${EET_STATUS_LABEL[s.receipt.status]} · ${kc2(s.receipt.celkKc)}`
  if (s.reason === 'error') return 'EET ✗ tržba se nezapsala — dejte vědět majiteli'
  return 'Do EET se neodesílá'
}
