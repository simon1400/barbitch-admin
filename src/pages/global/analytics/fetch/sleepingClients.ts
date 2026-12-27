import { fetchMirrorClients } from '../../../../lib/mirror'
import {
  getEventsHistory,
  fetchEmployeeNames,
  isAttended,
  isActive,
  todayStr,
} from './eventsHistory'

// «Спящие клиенты» — ходили, но давно не были и НЕ имеют будущей брони.
// own-booking фаза 4: контакты из НАШЕЙ коллекции client (зеркало Noona customers +
// клиенты движка), визиты/деньги/последний мастер считаем из истории броней.

/** Решение владельца 27.12.2026: не была больше года — не пишем. Как SEGMENT_MAX_DAYS у плановых рассылок (strapi, scheduled.ts). */
const MAX_MAIL_DAYS = 365

/** Можно ли выбрать клиентку для письма. */
export const canMail = (c: SleepingClient): boolean => Boolean(c.email) && !c.optOut && !c.tooOld

export interface SleepingClient {
  customerId: string
  name: string
  phone: string // '+420739505998' или ''
  email: string
  optOut?: boolean // отписалась от рассылок — письмо сервер не отправит
  tooOld?: boolean // не была больше MAX_MAIL_DAYS — письма не шлём
  visits: number
  lastVisit: string // 'YYYY-MM-DD'
  daysSince: number
  lastMaster: string
  spent: number // Kč, сумма цен состоявшихся визитов
}

// Все клиенты с историей (фильтрация по порогам — в UI, мгновенно)
export const getSleepingCandidates = async (force = false): Promise<SleepingClient[]> => {
  const [events, mirrorClients, empNames] = await Promise.all([
    getEventsHistory(force),
    fetchMirrorClients(),
    fetchEmployeeNames(),
  ])
  // чёрный список звать обратно незачем (s362)
  const customers = mirrorClients.filter((c) => c.stop !== 'blacklist').map((c) => ({
    id: c.customer,
    name: c.name,
    email: c.email || '',
    phone: c.phone || '',
    optOut: c.stop === 'optout',
  }))
  const today = todayStr()

  interface Acc {
    visits: number
    lastVisit: string
    lastMaster: string
    spent: number
    hasFuture: boolean
  }
  const byCustomer = new Map<string, Acc>()

  for (const e of events) {
    if (!e.customer) continue
    let acc = byCustomer.get(e.customer)
    if (!acc) {
      acc = { visits: 0, lastVisit: '', lastMaster: '', spent: 0, hasFuture: false }
      byCustomer.set(e.customer, acc)
    }
    if (e.date > today) {
      if (isActive(e)) acc.hasFuture = true
      continue
    }
    if (!isAttended(e)) continue
    acc.visits++
    acc.spent += e.price
    if (e.date >= acc.lastVisit) {
      acc.lastVisit = e.date
      acc.lastMaster = empNames.get(e.employee) ?? ''
    }
  }

  const msDay = 24 * 60 * 60 * 1000
  const now = new Date().getTime()
  const result: SleepingClient[] = []

  for (const c of customers) {
    if (!c.id) continue
    const acc = byCustomer.get(c.id)
    if (!acc || acc.visits === 0 || acc.hasFuture) continue
    const [y, m, d] = acc.lastVisit.split('-').map(Number)
    const daysSince = Math.floor((now - new Date(y, m - 1, d).getTime()) / msDay)
    result.push({
      customerId: c.id,
      name: c.name || '—',
      phone: c.phone,
      email: c.email,
      optOut: c.optOut,
      tooOld: daysSince > MAX_MAIL_DAYS,
      visits: acc.visits,
      lastVisit: acc.lastVisit,
      daysSince,
      lastMaster: acc.lastMaster,
      spent: Math.round(acc.spent),
    })
  }

  result.sort((a, b) => b.spent - a.spent)
  return result
}

export const buildCsv = (rows: SleepingClient[]): string => {
  const header = 'Jméno;Telefon;Email;Návštěv;Poslední návštěva;Dní;Mistr;Utraceno Kč'
  const esc = (s: string) => `"${s.replaceAll('"', '""')}"`
  const lines = rows.map((r) =>
    [
      esc(r.name),
      r.phone,
      r.email,
      r.visits,
      r.lastVisit,
      r.daysSince,
      esc(r.lastMaster),
      r.spent,
    ].join(';'),
  )
  return [header, ...lines].join('\n')
}
