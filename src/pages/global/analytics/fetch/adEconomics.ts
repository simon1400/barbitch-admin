// «Экономика рекламы» (s338): GET /api/engine/admin/ad-economics — считает сервер
// (strapi/src/api/booking-engine/services/ad-economics-core.ts), здесь только типы и запросы.
import { makeApiFetch } from '../../../../lib/apiFetch'

export type AdPlatform = 'google' | 'meta'
export type AdLight = 'grow' | 'hold' | 'watch' | 'cut' | 'few' | 'none'

export interface AdFigures {
  /** с учётом коэффициента DPH */
  spend: number
  clicks: number
  bookings: number
  done: number
  active: number
  cancelled: number
  noshow: number
  newClients: number
  returned: number
  revenueDone: number
  revenueActive: number
  repeatDone: number
  repeatActive: number
  repeatVisits: number
  newClientsRevenue: number
  /** брони с меткой + повторные визиты, вместе с календарём */
  revenue: number
  margin: number
  /** вычтено из доли салона; доля салона = margin + dph + materials (нет у старого сервера) */
  dph?: number
  materials?: number
  result: number
  /** PNO, %: только состоявшиеся → + календарь → + повторные (главный) */
  pnoDone: number | null
  pnoActive: number | null
  pno: number | null
  cac: number | null
  ltv: number | null
  vouchers: number
  vouchersSum: number
  light: AdLight
}

export interface AdTotals extends AdFigures {
  resultWithFees: number
  pnoWithFees: number | null
  /** предел PNO: сколько % выручки остаётся салону до рекламы */
  marginPct: number | null
  /** доля выручки, маржа которой посчитана по ставке, а не по закрытому визиту */
  estimatedPct: number
}

export interface AdCampaign extends AdFigures {
  key: string
  platform: AdPlatform
  name: string
}

export interface AdWeek {
  week: string
  spend: number
  margin: number
  revenue: number
  pno: number | null
}

export interface AdCohort {
  month: string
  clients: number
  returned: number
  perClient: number
  byDays: { days: number; perClient: number | null }[]
}

export interface AdFreshness {
  connected: boolean
  loadedAt: string | null
  lastDay: string | null
  error: string | null
  missing: number
  missingFrom: string | null
  missingTo: string | null
}

export interface AdManual {
  batchId: string
  platform: AdPlatform
  name: string
  from: string
  to: string
  sum: number
}

export interface AdVatRule {
  from: string
  adCoef: number
  vatPayer: boolean
}

export interface AdSettings {
  vat: AdVatRule[]
  growPno: number
  holdPno: number
  cutPno: number
  targetFrom: number
  targetTo: number
  minSpend: number
}

export interface AdEconomics {
  /** с этого дня записывается источник броней */
  start: string
  clamped: boolean
  from: string
  to: string
  campaigns: AdCampaign[]
  platforms: Record<AdPlatform, AdFigures>
  totals: AdTotals
  weeks: AdWeek[]
  /** покупки ваучеров по первому заходу (как окупаемость) */
  vouchers: { label: string; count: number; sum: number }[]
  /** s351: те же покупки по последнему заходу; нет у старого Strapi */
  vouchersLast?: { label: string; count: number; sum: number }[]
  averages: { from: string; to: string; materials: number; cardShare: number; avgRate: number }
  fees: { total: number; items: { date: string; name: string; sum: number }[] }
  prev: { from: string; to: string; totals: AdTotals } | null
  cohorts: AdCohort[]
  freshness: Record<AdPlatform, AdFreshness>
  manual: AdManual[]
  known: { google: { id: string; name: string }[]; meta: string[] }
  settings: AdSettings
}

export interface AdManualInput {
  platform: AdPlatform
  from: string
  to: string
  sumKc: string
  campaignId?: string
  name?: string
}

const CODE_MESSAGES: Record<string, string> = {
  owner_only: 'Sekce je dostupná jen majiteli — přihlaste se znovu.',
  range_too_long: 'Příliš dlouhé období — nejvýše 400 dní.',
  bad_range: 'Zkontrolujte data období.',
}

const adFetch = makeApiFetch('/api/engine/admin', CODE_MESSAGES, (status) => `Chyba ${status}`)

export const fetchAdEconomics = (from: string, to: string) =>
  adFetch<AdEconomics>('GET', `/ad-economics?from=${from}&to=${to}`)
export const saveAdSettings = (s: AdSettings) => adFetch<AdSettings>('PUT', '/ad-economics/settings', s)
export const addAdSpend = (v: AdManualInput) => adFetch<{ ok: true }>('POST', '/ad-economics/manual', v)
export const deleteAdSpend = (batchId: string) => adFetch<{ ok: true }>('DELETE', `/ad-economics/manual/${batchId}`)
export const syncMetaSpend = () => adFetch<{ ok?: true; rows?: number; skipped?: string }>('POST', '/ad-economics/meta-sync')
