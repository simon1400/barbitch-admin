import { strapiQuery } from '../../../../lib/strapiQuery'
import { fetchAllPagesAxios } from '../../../../lib/strapiPaginate'
import { Axios } from '../../../../lib/api'
import { sendCampaign } from '../../../../lib/campaignApi'
import type { CampaignSendResult } from '../../../../lib/campaignApi'
import { fetchMirrorClients } from '../../../../lib/mirror'
import { CONVERSION_DAYS } from './conversion'
import { getEventsHistory, isActive, isAttended, todayStr } from './eventsHistory'

// Отправка win-back кампаний из таба «Спящие» + лог рассылок.
// Лог: Strapi `email-campaign-log`, ОДНА запись = ОДНА кампания
// (recipients — json-массив; по-письмово было бы ~300 POST-ов через pooler).
// Письма шлются через Strapi (api::campaign) — он проверяет права владельца,
// режет отписавшихся/заблокированных и только потом зовёт client-роут
// /api/send-bulk-email (Resend, шаблоны client/src/app/api/email-templates/*.html).


interface CampaignExtraVar {
  key: string // {{key}} в html-шаблоне
  label: string
  defaultValue: string
}

export interface CampaignTemplate {
  key: string // имя html-файла шаблона на клиенте
  name: string
  subject: string
  extras: CampaignExtraVar[] // кампейн-переменные (одинаковы для всех получателей)
}

const plusDays = (days: number): string => {
  const d = new Date(Date.now() + days * 86400000)
  return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`
}

// Новый шаблон = html-файл в client/src/app/api/email-templates/ + строка здесь
export const CAMPAIGN_TEMPLATES: CampaignTemplate[] = [
  {
    key: 'win-back',
    name: 'Win-back — „Chybíte nám“',
    subject: 'Chybíte nám! Máme pro vás slevu 💕',
    extras: [
      { key: 'discount', label: 'Sleva (text v e-mailu)', defaultValue: '20 %' },
      { key: 'validUntil', label: 'Platí do', defaultValue: plusDays(30) },
    ],
  },
]

export interface CampaignRecipient {
  customerId: string
  email: string
  name: string
  daysAway?: string // «98 dní» / «přes 4 měsíce» — для {{daysAway}} в win-back
}

// Человеческая давность по-чешски (для строки «UŽ JE TO …» в письме)
export const daysAwayLabel = (days: number): string => {
  if (days < 60) return `${days} dní`
  const m = Math.floor(days / 30)
  return `přes ${m} ${m >= 5 ? 'měsíců' : 'měsíce'}`
}

export interface SentInfo {
  lastSentAt: string // ISO
  template: string
}

// Фильтр таба «Спящие» на момент отправки — кому именно слали
export interface CampaignFilters {
  minDays: number // «не были более N дней»
  maxDays: number // «но менее N дней», 0 = без лимита
  minVisits: number
}

// Две строки для компактного чипа: «60–120 дн.» / «2+ визитов»
export const formatFilterParts = (f: CampaignFilters): [string, string] => [
  f.maxDays > 0 ? `${f.minDays}–${f.maxDays} dní` : `${f.minDays}+ dní`,
  `${f.minVisits}+ návštěv`,
]

export interface CampaignLog {
  documentId: string
  createdAt: string // ISO — момент отправки
  template: string
  subject: string
  source: string // 'sleeping' — отсюда; 'scheduled' — «Email kampaň»
  count: number
  recipients: CampaignRecipient[]
  filters: CampaignFilters | null // null у старых кампаний (поля ещё не было)
}

// Все кампании (новые сверху)
export const fetchCampaignLogs = async (): Promise<CampaignLog[]> => {
  const logs: CampaignLog[] = []
  // Если Strapi ещё без поля `filters` (старый деплой) — запрос с ним даёт 400
  // «Invalid key filters». Не терять ВЕСЬ лог (защита от дублей!), а ретраить без него.
  let withFilters = true
  const buildQuery = (page: number) => {
    const fields = ['template', 'subject', 'count', 'recipients', 'source', 'createdAt']
    if (withFilters) fields.splice(5, 0, 'filters')
    return strapiQuery(
      {
        fields,
        sort: ['createdAt:desc'],
        pagination: { page, pageSize: 100 },
      },
    )
  }

  const data = await fetchAllPagesAxios<Record<string, unknown>>(
    '/api/email-campaign-logs',
    buildQuery,
    {
      pageSize: 100,
      // повтор ТОЙ ЖЕ страницы, но уже без поля filters
      onPageError: (e) => {
        if (withFilters) {
          withFilters = false
          return 'retry'
        }
        throw e
      },
    },
  )

  for (const log of data) {
    logs.push({
      documentId: String(log.documentId ?? ''),
      createdAt: String(log.createdAt ?? ''),
      template: String(log.template ?? ''),
      subject: String(log.subject ?? ''),
      source: String(log.source ?? ''),
      count: Number(log.count) || 0,
      recipients: (Array.isArray(log.recipients) ? log.recipients : []) as CampaignRecipient[],
      filters:
        log.filters && typeof log.filters === 'object'
          ? (log.filters as CampaignFilters)
          : null,
    })
  }
  return logs
}

const mailKey = (email: string | undefined): string => (email ?? '').trim().toLowerCase()

// customerId → последняя отправка (по всем кампаниям).
// 🟥 s362: сверять по одному customerId нельзя — рассылки «Email kampaň» пишут в журнал
// documentId карточки, а в аналитике ключ старых клиенток — noonaCustomerId. Из-за этого
// защита от повторных писем не видела декабрьские рассылки. Общее у них — адрес.
export const buildLastSentMap = (
  logs: CampaignLog[],
  clients: { customerId: string; email: string }[],
): Map<string, SentInfo> => {
  const map = new Map<string, SentInfo>()
  const byMail = new Map<string, SentInfo>()
  // logs отсортированы desc → берём первую встреченную (самую свежую)
  for (const log of logs) {
    for (const r of log.recipients) {
      const info = { lastSentAt: log.createdAt, template: log.template }
      const mail = mailKey(r.email)
      if (mail && !byMail.has(mail)) byMail.set(mail, info)
      if (r.customerId && !map.has(r.customerId)) map.set(r.customerId, info)
    }
  }
  for (const c of clients) {
    const sent = byMail.get(mailKey(c.email))
    const known = map.get(c.customerId)
    if (sent && (!known || sent.lastSentAt > known.lastSentAt)) map.set(c.customerId, sent)
  }
  return map
}

export const saveCampaignLog = async (
  template: string,
  subject: string,
  recipients: CampaignRecipient[],
  filters: CampaignFilters,
): Promise<void> => {
  await Axios.post('/api/email-campaign-logs', {
    data: {
      template,
      subject,
      source: 'sleeping',
      count: recipients.length,
      recipients,
      filters,
    },
  })
}

// Результат отправки = ответ Strapi: помимо счётчиков несёт разбивку отсева
// (отписался / чёрный список / без согласия) — её показывает UI.
export type SendResult = CampaignSendResult

// Отправка идёт через Strapi (api::campaign): там гейт владельца и отсев
// отписавшихся/заблокированных. Напрямую в client-роут больше не ходим — он
// закрыт серверным секретом (s175).
export const sendBulkEmail = async (
  template: string,
  subject: string,
  recipients: CampaignRecipient[],
  extraVariables: Record<string, string> = {},
): Promise<SendResult> =>
  sendCampaign(
    template,
    subject,
    recipients.map((r) => ({
      email: r.email,
      variables: { ...extraVariables, name: r.name, daysAway: r.daysAway ?? '' },
    })),
    'sleeping',
  )

export const daysSinceIso = (iso: string): number =>
  Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)

// ─── Конверсия кампаний: кто из получателей реально записался ПОСЛЕ отправки ──
// s362: считаются брони, СОЗДАННЫЕ в первые CONVERSION_DAYS дней после письма. Раньше
// брали любую бронь с датой позже отправки, без срока: и сделанные до письма, и через полгода.
// Только письма отсюда; рассылки «Email kampaň» считает сервер на своей странице.

interface CampaignConversion {
  customerId: string
  name: string
  email: string
  bookingDate: string // первая запись после отправки, 'YYYY-MM-DD'
  attended: boolean // уже была (визит состоялся) или ещё только записана
  // та же статистика, что в основной таблице «Спящие» (считается из истории
  // событий — в списке спящих этих клиентов уже нет, у них есть будущая бронь)
  visits: number // состоявшихся визитов (до сегодня)
  lastVisit: string // 'YYYY-MM-DD' последнего состоявшегося визита ('' если нет)
  daysSince: number // дней с последнего визита
  spent: number // Kč, сумма цен состоявшихся визитов
}

export interface CampaignResult {
  log: CampaignLog
  converted: CampaignConversion[]
  pct: number // % записавшихся от получателей
}

export const getCampaignResults = async (logs: CampaignLog[]): Promise<CampaignResult[]> => {
  if (!logs.length) return []
  const sleepingLogs = logs.filter((l) => l.source === 'sleeping')
  if (!sleepingLogs.length) return []
  const [events, clients] = await Promise.all([getEventsHistory(), fetchMirrorClients()])
  // у одной почты бывает несколько карточек — бронь могла лечь на любую
  const keysByMail = new Map<string, string[]>()
  for (const c of clients) {
    const mail = mailKey(c.email)
    if (mail) keysByMail.set(mail, [...(keysByMail.get(mail) ?? []), c.customer])
  }
  const today = todayStr()

  // По клиентам: активные брони (для поиска записи после отправки) + та же
  // статистика визитов, что в основной таблице спящих (visits/lastVisit/spent)
  interface CustStats {
    bookings: { date: string; createdAt: number }[] // не cancelled и не noshow, включая будущие
    visits: number
    lastVisit: string
    spent: number
  }
  const byCustomer = new Map<string, CustStats>()
  for (const e of events) {
    if (!e.customer || !isActive(e)) continue
    let s = byCustomer.get(e.customer)
    if (!s) {
      s = { bookings: [], visits: 0, lastVisit: '', spent: 0 }
      byCustomer.set(e.customer, s)
    }
    if (e.status !== 'noshow') s.bookings.push({ date: e.date, createdAt: Date.parse(e.createdAt) })
    if (e.date <= today && isAttended(e)) {
      s.visits++
      s.spent += e.price
      if (e.date > s.lastVisit) s.lastVisit = e.date
    }
  }

  const msDay = 24 * 60 * 60 * 1000
  const now = Date.now()
  const daysSinceDate = (date: string): number => {
    if (!date) return 0
    const [y, m, d] = date.split('-').map(Number)
    return Math.floor((now - new Date(y, m - 1, d).getTime()) / msDay)
  }

  return sleepingLogs.map((log) => {
    const sentAt = Date.parse(log.createdAt)
    const until = sentAt + CONVERSION_DAYS * msDay
    const converted: CampaignConversion[] = []
    for (const r of log.recipients) {
      const keys = new Set([r.customerId, ...(keysByMail.get(mailKey(r.email)) ?? [])])
      const cards = [...keys].map((k) => byCustomer.get(k)).filter((s) => s !== undefined)
      const [first] = cards
        .flatMap((s) => s.bookings)
        .filter((b) => b.createdAt >= sentAt && b.createdAt < until)
        .sort((a, b) => a.createdAt - b.createdAt)
      if (!first) continue
      const lastVisit = cards.reduce((a, s) => (s.lastVisit > a ? s.lastVisit : a), '')
      converted.push({
        customerId: r.customerId,
        name: r.name,
        email: r.email,
        bookingDate: first.date,
        attended: first.date <= today,
        visits: cards.reduce((a, s) => a + s.visits, 0),
        lastVisit,
        daysSince: daysSinceDate(lastVisit),
        spent: Math.round(cards.reduce((a, s) => a + s.spent, 0)),
      })
    }
    return {
      log,
      converted,
      pct: log.recipients.length
        ? Math.round((converted.length / log.recipients.length) * 100)
        : 0,
    }
  })
}
