import { API_URL as strapiUrl } from './config'
// Единая точка отправки маркетинговых рассылок из админки (s175).
//
// Раньше все пути (страница «Email kampaň», win-back из «Спящих», письма
// «Дозапись в окно» — удалены в s197) дёргали client-роут /api/send-bulk-email напрямую.
// Роут был открыт в интернет без авторизации, а получателей никто не проверял:
// клиент, ответивший NEZASÍLAT, всё равно получал письмо со скидкой.
//
// Теперь запрос идёт в Strapi (JWT владельца), который сам режет отписавшихся и
// заблокированных и только потом зовёт client-роут с серверным секретом.
// Фильтрация намеренно НЕ здесь: из браузера её можно было бы обойти.

import { getToken } from '../services/auth'

export interface CampaignRecipientInput {
  email: string
  variables?: Record<string, string>
}

export interface CampaignSkipped {
  invalid: number
  duplicate: number
  optOut: number
  blacklisted: number
  noConsent: number
}

export interface CampaignSendResult {
  total: number
  successful: number
  failed: number
  skipped: CampaignSkipped
  skippedDetail: Array<{ email: string; reason: string }>
  acceptedEmails: string[]
  /** кому письмо реально ушло (s323) */
  sentEmails?: string[]
  requireConsent: boolean
}

export async function sendCampaign(
  template: string,
  subject: string,
  recipients: CampaignRecipientInput[],
  source = 'admin',
): Promise<CampaignSendResult> {
  const res = await fetch(`${strapiUrl}/api/campaign/send`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken() || ''}`,
    },
    body: JSON.stringify({ template, subject, recipients, source }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error?.message || 'Odeslání selhalo')
  return data as CampaignSendResult
}

export interface VoucherConfirmationInput {
  email: string
  buyerName: string
  recipientName: string
  voucherId: string
  validUntil: string
  /** s274: voucher na konkrétní službu — jiná pravidla v e-mailu */
  serviceName?: string
  /** s328: přiložit PDF voucheru (částka = šablona public/vouchers/<sum>.pdf; u služby jen > 0) */
  attachPdfSum?: number
}

// Письмо «voucher zaplacen» покупателю. Раньше страница «Potvrzení voucheru»
// POST-ила прямо на barbitch.cz/api/send-confirmation-voucher, а тот роут был
// открыт в интернет без авторизации (s181, п. 1.3). Теперь тот же путь, что у
// рассылок: сюда → Strapi (JWT владельца) → client-роут с серверным секретом.
export async function sendVoucherConfirmation(input: VoucherConfirmationInput): Promise<void> {
  const res = await fetch(`${strapiUrl}/api/campaign/voucher-confirmation`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken() || ''}`,
    },
    body: JSON.stringify(input),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error?.message || 'Nepodařilo se odeslat email')
}

// «отписался 2, в чёрном списке 1» — короткая сводка для плашки в UI
export const skippedSummary = (s: CampaignSkipped | undefined): string => {
  if (!s) return ''
  const parts: string[] = []
  if (s.optOut) parts.push(`odhlášeno: ${s.optOut}`)
  if (s.blacklisted) parts.push(`na blacklistu: ${s.blacklisted}`)
  if (s.noConsent) parts.push(`bez souhlasu: ${s.noConsent}`)
  if (s.invalid) parts.push(`neplatná adresa: ${s.invalid}`)
  if (s.duplicate) parts.push(`duplicity: ${s.duplicate}`)
  return parts.join(', ')
}

// ── s323: отложенные кампании (api::scheduled-campaign, только владелец) ──

export type ScheduledStatus = 'planned' | 'sending' | 'sent' | 'cancelled' | 'failed'

export interface SegmentCounts {
  clients: number
  invalid: number
  duplicate: number
  optOut: number
  blacklisted: number
  noVisit: number
  recentVisit: number
  /** s340: poslední návštěva před více než rokem */
  oldVisit?: number
  futureBooking: number
  total: number
}

export interface ScheduledPreview {
  at: string
  counts: SegmentCounts
  test: { sent: boolean; to: string | null; reason: string | null }
  manual: boolean
}

export interface ScheduledBookingItem {
  documentId: string
  byLink: boolean
  recipient: boolean
  clientName: string
  employeeName: string
  date: string | null
  startsAt: string | null
  services: string[]
  totalPrice: number
  status: string
  createdAt: string
  createdByName: string | null
}

export interface ScheduledCampaign {
  documentId: string
  name: string
  template: string
  subject: string
  preheader: string
  segment: string
  segmentLabel: string
  sendAt: string
  campaignStatus: ScheduledStatus
  previewSentAt: string | null
  sentAt: string | null
  result: {
    queued: number | null
    sent: number
    failed: number
    skipped: number
    segmentCounts: SegmentCounts | null
    preview: ScheduledPreview | null
    stopReason: string | null
    finishedAt: string | null
  }
  stats: {
    byLink: { count: number; sum: number }
    after7d: { count: number; sum: number; clients: number }
    /** s351: покупки ваучеров (номинал): по ссылке из письма и получательницами за 7 дней; нет у старого Strapi */
    vouchers?: { byLink: { count: number; sum: number }; after7d: { count: number; sum: number } }
    windowClosed: boolean
    /** s326: брони, попавшие в цифры (по ссылке и/или от получательниц за 7 дней), новые сверху */
    items?: ScheduledBookingItem[]
  } | null
}

const ownerFetch = async (path: string, method = 'GET') => {
  const res = await fetch(`${strapiUrl}/api/campaign/scheduled${path}`, {
    method,
    headers: { Authorization: `Bearer ${getToken() || ''}` },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error?.message || `Chyba ${res.status}`)
  return data
}

export const fetchScheduledCampaigns = async (): Promise<ScheduledCampaign[]> =>
  ((await ownerFetch('')) as { data: ScheduledCampaign[] }).data || []

export const cancelScheduledCampaign = async (documentId: string): Promise<void> => {
  await ownerFetch(`/${encodeURIComponent(documentId)}/cancel`, 'POST')
}

export const testScheduledCampaign = async (documentId: string): Promise<ScheduledPreview> =>
  (await ownerFetch(`/${encodeURIComponent(documentId)}/test`, 'POST')) as ScheduledPreview
