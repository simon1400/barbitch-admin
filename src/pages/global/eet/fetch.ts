// EET 2.0: ručky /api/engine/admin/eet/* (stránka jen pro majitele, souhrn dne pro vedení).
import type { EetReceipt } from '../../../lib/eet'
import { makeApiFetch } from '../../../lib/apiFetch'

export type EetEnvName = 'playground' | 'production'

export interface EetSummary {
  enabled: boolean
  env?: EetEnvName
  sent?: number
  pending?: number
  rejected?: number
  missing?: number
  mismatch?: number
}

export interface EetDayItem {
  type: 'visit' | 'voucher'
  docId: string
  label: string
  time?: string | null
  master?: string
  cash?: boolean
  voucher?: { idVoucher: string; serviceName: string | null } | null
  /** voucher prodaný přes „Prodej v salonu“; false = zadaný ručně, mohl být zaplacen převodem */
  salonSale?: boolean
  expectedKc: number
  reason: string | null
  state: 'ok' | 'missing' | 'mismatch' | 'none'
  receipt: EetReceipt | null
}

export interface EetDay {
  date: string
  enabled: boolean
  env: EetEnvName
  start: string | null
  /** co chybí v nastavení serveru */
  problems: string[]
  certs: { key: string; from: string; validTo?: string; daysLeft?: number; matchesPayer?: boolean; error?: boolean }[]
  totals: { sentKc: number; sent: number; pending: number; rejected: number; manualKc: number }
  receipts: EetReceipt[]
  /** neodeslané a odmítnuté za všechny dny */
  open: EetReceipt[]
  items: EetDayItem[]
  /** tržba v EET je, návštěva už ne */
  orphans: EetReceipt[]
}

export interface EetVerifyResult {
  ok: boolean
  env: EetEnvName
  code: number | null
  message: string | null
  warnings: { code: number; text: string }[]
}

const api = makeApiFetch('/api/engine/admin/eet', { owner_only: 'EET vidí jen majitel' }, (s) => `Chyba ${s}`)
const enc = encodeURIComponent

export const fetchEetSummary = (date: string) => api<EetSummary>('GET', `/summary?date=${date}`)
export const fetchEetDay = (date: string) => api<EetDay>('GET', `/day?date=${date}`)
export const verifyEet = () => api<EetVerifyResult>('POST', '/verify')
export const retryReceipt = (id: string) => api('POST', `/receipts/${enc(id)}/retry`)
export const stornoReceipt = (id: string) => api('POST', `/receipts/${enc(id)}/storno`)
export const syncVisit = (id: string, manual?: boolean) =>
  api('POST', `/visits/${enc(id)}`, manual === undefined ? undefined : { manual })
export const sendVoucher = (id: string) => api('POST', `/vouchers/${enc(id)}`)
