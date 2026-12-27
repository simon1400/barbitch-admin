import { fmtCsDate, ymdPrague } from '../../../../utils/date'
import { CONVERSION_DAYS } from './conversion'
import { fetchAllPagesStrapi } from '../../../../lib/strapiRest'
import {
  fetchOptOuts,
  getOptOutVersion,
  setReminderOptOut as setOptOutFlag,
} from '../../../../lib/unsubscribes'

// Автонапоминания «пора записаться снова» (comeback-reminder, крон 11:00 Праги).
// Лог отправок пишет ТОЛЬКО сервер (strapi api::comeback-reminder-log) — Public-прав
// у коллекции нет, читаем через fetchAllPagesStrapi (явный Bearer, см. lib/mirror.ts).
// Отписка клиента = поле client.reminderOptOut (его же проверяет сервис перед отправкой).
// Журнал и список отписок — «Email kampaň» → «Odhlášení» (lib/unsubscribes.ts, s335);
// здесь отписки нужны только для пометки «отписана» и плитки.

interface ComebackLog {
  id: number
  documentId: string
  clientDocId: string
  clientName: string | null
  email: string | null
  lastVisitDate: string | null
  serviceTitle: string | null
  bookingDocId: string | null
  sentAt: string
}

interface ConvBooking {
  documentId: string
  date: string
  createdAt: string
  status: string
  client: { documentId: string } | null
}

export interface ComebackRow extends ComebackLog {
  optedOut: boolean
  /** бронь, созданная в первые CONVERSION_DAYS дней после письма (атрибуция конверсии, приблизительная) */
  bookedDate: string | null
  bookedAt: string | null
}

export interface ComebackDay {
  day: string // YYYY-MM-DD (Прага)
  sent: number
  converted: number
}

export interface ComebackReport {
  rows: ComebackRow[] // desc по sentAt
  byDay: ComebackDay[] // asc по дате
  totals: {
    sent: number
    clients: number
    converted: number
    convRate: number // 0..100
    last7: number
    optOut: number
  }
}

/** День отправки в пражской зоне. */
export const dayKeyPrague = ymdPrague

export const fmtDay = fmtCsDate

const fetchLogs = (): Promise<ComebackLog[]> =>
  fetchAllPagesStrapi<ComebackLog>('/api/comeback-reminder-logs?sort=sentAt:desc')

/** Брони, созданные начиная с fromIso (для атрибуции «записалась после письма»). */
const fetchBookingsCreatedSince = (fromIso: string): Promise<ConvBooking[]> =>
  fetchAllPagesStrapi<ConvBooking>(
    `/api/bookings?filters[createdAt][$gte]=${encodeURIComponent(fromIso)}` +
      `&filters[status][$in][0]=active&filters[status][$in][1]=checkedOut` +
      // интерные брони (s203) не конверсия письма. NULL-безопасно: у старых
      // броней колонка NULL, и `$ne=true` отбросил бы их все (см. booking-kind.ts)
      `&filters[$or][0][internal][$null]=true&filters[$or][1][internal][$eq]=false` +
      `&fields[0]=date&fields[1]=createdAt&fields[2]=status` +
      `&populate[client][fields][0]=name&sort=createdAt:asc`,
  )

let cache: { ts: number; optOutVersion: number; data: ComebackReport } | null = null
const TTL_MS = 2 * 60 * 1000

export const getComebackReport = async (force = false): Promise<ComebackReport> => {
  if (
    !force &&
    cache &&
    cache.optOutVersion === getOptOutVersion() &&
    Date.now() - cache.ts < TTL_MS
  ) {
    return cache.data
  }

  const optOutVersion = getOptOutVersion()
  const [logs, optOuts] = await Promise.all([fetchLogs(), fetchOptOuts()])

  // конверсии считаем только с самого раннего письма (раньше — не наша заслуга)
  let bookings: ConvBooking[] = []
  if (logs.length) {
    const minSent = logs.reduce((m, l) => (l.sentAt < m ? l.sentAt : m), logs[0].sentAt)
    bookings = await fetchBookingsCreatedSince(minSent)
  }

  const byClient = new Map<string, ConvBooking[]>()
  for (const b of bookings) {
    const key = b.client?.documentId
    if (!key) continue
    const arr = byClient.get(key)
    if (arr) arr.push(b)
    else byClient.set(key, [b])
  }

  const optOutSet = new Set(optOuts.map((c) => c.documentId))

  const rows: ComebackRow[] = logs.map((l) => {
    const sentDay = dayKeyPrague(l.sentAt)
    // без срока (до s362) письму засчитывались и брони через 2–4 месяца
    const until = Date.parse(l.sentAt) + CONVERSION_DAYS * 86400000
    // бронь создана позже письма И визит не в прошлом относительно письма
    const hit = (byClient.get(l.clientDocId) || []).find(
      (b) => b.createdAt > l.sentAt && Date.parse(b.createdAt) < until && b.date >= sentDay,
    )
    return {
      ...l,
      optedOut: optOutSet.has(l.clientDocId),
      bookedDate: hit?.date ?? null,
      bookedAt: hit?.createdAt ?? null,
    }
  })

  const dayMap = new Map<string, ComebackDay>()
  for (const r of rows) {
    const day = dayKeyPrague(r.sentAt)
    const cur = dayMap.get(day) || { day, sent: 0, converted: 0 }
    cur.sent += 1
    if (r.bookedDate) cur.converted += 1
    dayMap.set(day, cur)
  }
  const byDay = [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day))

  const uniqueClients = new Set(rows.map((r) => r.clientDocId))
  const convertedClients = new Set(rows.filter((r) => r.bookedDate).map((r) => r.clientDocId))
  const weekAgo = Date.now() - 7 * 86400000
  const last7 = rows.filter((r) => new Date(r.sentAt).getTime() >= weekAgo).length

  const data: ComebackReport = {
    rows,
    byDay,
    totals: {
      sent: rows.length,
      clients: uniqueClients.size,
      converted: convertedClients.size,
      convRate: uniqueClients.size
        ? Math.round((convertedClients.size / uniqueClients.size) * 1000) / 10
        : 0,
      last7,
      optOut: optOuts.length,
    },
  }

  cache = { ts: Date.now(), optOutVersion, data }
  return data
}

/** Отписка кнопкой из таблицы писем; кэш отчёта сбросится сам по версии флага. */
export const setReminderOptOut = setOptOutFlag
