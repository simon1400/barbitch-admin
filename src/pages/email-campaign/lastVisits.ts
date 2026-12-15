// Последний визит отписавшейся клиентки (дата + мастер) — для «Odhlášení» (s342,
// просьба владельца: не копировать имя и не искать в модуле клиентов).
// Источник — общий кэш истории броней аналитики (eventsHistory, тот же, что у
// «Spící klientky»): ключ клиентки там `noonaCustomerId || documentId`.
import { fetchAllPagesStrapi } from '../../lib/strapiRest'
import {
  fetchEmployeeNames,
  getEventsHistory,
  isAttended,
  todayStr,
} from '../global/analytics/fetch/eventsHistory'

export interface LastVisit {
  date: string // 'YYYY-MM-DD'
  master: string
}

const CHUNK = 100

/** documentId клиентки → ключ в истории броней. */
const fetchHistoryKeys = async (docIds: string[]): Promise<Map<string, string>> => {
  const keys = new Map<string, string>()
  for (let i = 0; i < docIds.length; i += CHUNK) {
    const part = docIds.slice(i, i + CHUNK)
    const filter = part.map((d, k) => `filters[documentId][$in][${k}]=${encodeURIComponent(d)}`).join('&')
    const rows = await fetchAllPagesStrapi<{ documentId: string; noonaCustomerId?: string | null }>(
      `/api/clients?${filter}&fields[0]=noonaCustomerId`,
    )
    for (const r of rows) keys.set(r.documentId, r.noonaCustomerId || r.documentId)
  }
  return keys
}

/** documentId → последний состоявшийся визит; нет визитов → клиентки в карте нет. */
export const fetchLastVisits = async (docIds: string[]): Promise<Map<string, LastVisit>> => {
  const ids = [...new Set(docIds.filter(Boolean))]
  if (!ids.length) return new Map()
  const [keys, events, empNames] = await Promise.all([
    fetchHistoryKeys(ids),
    getEventsHistory(),
    fetchEmployeeNames(),
  ])
  const today = todayStr()
  const byKey = new Map<string, LastVisit>()
  for (const e of events) {
    if (!e.customer || e.date > today || !isAttended(e)) continue
    const cur = byKey.get(e.customer)
    if (!cur || e.date >= cur.date) {
      byKey.set(e.customer, { date: e.date, master: empNames.get(e.employee) ?? '' })
    }
  }
  const out = new Map<string, LastVisit>()
  for (const id of ids) {
    const v = byKey.get(keys.get(id) ?? id)
    if (v) out.set(id, v)
  }
  return out
}
