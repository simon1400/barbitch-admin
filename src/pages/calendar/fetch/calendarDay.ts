// Календарь резервационной системы (own-booking). Источник данных — ТОЛЬКО наша
// локальная БД (Strapi): booking / salon-hour / time-block / personal. Noona здесь
// НЕ участвует (на локале строим систему такой, какой она будет после отключения
// Noona). Все GET с явным Bearer (booking содержит PII → Public-права не включаем).

import { Axios } from '../../../lib/api'
import { authHeaders } from '../../../lib/authHeaders'
import {
  addDaysYmd,
  dowOfYmd,
  isoToMinPrague,
  nowMinPrague,
  todayYmd,
  WEEKDAYS_CS,
} from '../../../utils/date'
import { engineCalendarDay, engineCalendarWeek, engineClientHistory } from './engineApi'
import type { MirrorSalonHour, MirrorTimeBlock } from '../../../lib/mirror'
import { type ActivePersonal, fetchActivePersonals } from '../../../lib/personals'
import type { BookingStatus } from '../../../lib/bookingStatus'


interface CalendarService {
  title: string
  price: number | null
  durationMin: number | null
  // полная (senior) цена позиции на момент брони — по ней движок пересчитывает
  // цену при переносе к мастеру другого тира (junior −20 %)
  seniorPrice?: number | null
}

export interface CalendarBooking {
  id: number
  documentId: string
  clientNameRaw: string
  employeeNameRaw: string
  noonaEmployeeId: string
  date: string
  startsAt: string | null
  endsAt: string | null
  status: BookingStatus
  // клиент dorazil (промежуточный шаг перед checkedOut) — зелёный лейбл на карточке
  arrived?: boolean
  services: CalendarService[] | null
  totalPrice: number | null
  // цена задана вручную ИЛИ системной скидкой (bitchcard/дозапись) — такую бронь
  // движок при смене мастера не репрайсит
  priceOverride?: boolean | null
  comment: string | null
  customerComment: string | null
  bsChannel: string | null
  // происхождение брони: 'site' | 'admin' (движок) или сырой origin Noona (зеркало)
  origin: string | null
  // имя админа, создавшего бронь из календаря (adminCreateBooking)
  createdByName: string | null
  // момент создания: noonaCreatedAt у зеркальных, createdAt (Strapi) у движковых
  createdAt: string | null
  noonaCreatedAt: string | null
  // s345: когда и кто отменил (администратор — логин, клиентка — «klientka — kabinet / odkaz z e-mailu»);
  // у отмен клиенткой до 16.12.2026 времени нет
  cancelledAt?: string | null
  cancelledBy?: string | null
  // клиент (populate) — documentId для истории, email для дефолта чекбокса
  // уведомления, phone+email показываются в drawer (контакт для администратора),
  // blacklisted — статус/toggle блэклиста в карточке Kontakt
  client?: {
    documentId?: string
    email?: string | null
    phone?: string | null
    name?: string | null
    blacklisted?: boolean | null
    blacklistReason?: string | null
  } | null
  // заметка о клиентке (s267, `clients.notes` без строк слияния дублей) — общая
  // на все её брони; мастеру сервер отдаёт её только у СВОИХ броней
  clientNote?: string | null
  // кастомный лейбл (снапшот из справочника booking-label)
  label?: { name: string; color: string } | null
  // структурированная скидка дозаписи с thank-you (rebook −15%, пишет движок);
  // applied=false — админ скидку снял (цена возвращена к полной)
  discount?: {
    type: string
    percent: number
    discountKc: number
    originalPrice: number
    applied: boolean
  } | null
  // Сумма ПРИМЕНЁННОЙ к этой брони награды bitchcard (redemption.discountKc).
  // Приходит вместе с бронью из ответа движка, чтобы
  // календарь мог показать мастеру процент от ПОЛНОЙ цены (скидку несёт салон).
  redemptionKc?: number | null
  // Визит закрыт с причиной ручной цены «меньшая работа» (s241) — доля мастера
  // считается от цены брони, а не от каталожной. У остальных броней поля нет.
  priceBasis?: 'paid' | null
  // «Interní rezervace» (s203): запись СОТРУДНИКА салона. Время мастера НЕ занимает —
  // на этот слот может записаться реальный клиент (и сайт, и админка).
  // ⚠️ У броней, созданных до появления поля, приходит undefined/null — это ОБЫЧНАЯ
  // бронь, поэтому везде сравниваем строго с true, а не «!== false».
  internal?: boolean | null
  // кого обслуживают по интерной брони (personal) — бейдж «🤝 Interní · pro: …»
  internalFor?: { documentId?: string; name?: string | null } | null
  // «Korekce zdarma» (s210): бронь — бесплатная коррекция, доля мастера переносится
  // с исходного визита korekceOf. У старых броней NULL = не коррекция (сравнивать с true).
  korekce?: boolean | null
  // исходный визит; мастеру сервер отдаёт его без цены и услуг
  korekceOf?: {
    documentId: string
    date?: string | null
    startsAt?: string | null
    employeeNameRaw?: string | null
    services?: { title: string }[] | null
    totalPrice?: number | string | null
    status?: string | null
  } | null
}

/** Интерная бронь (s203). NULL/undefined у старых строк = обычная. */
export const isInternalBooking = (b: Pick<CalendarBooking, 'internal'>): boolean => b.internal === true

// approved — блок действует (занимает время); pending — ждёт подтверждения владельца;
// rejected — владелец отклонил (в календаре виден помеченным, слоты НЕ занимает).
type BlockApproval = 'approved' | 'pending' | 'rejected'

export interface BlockedRange {
  startMin: number
  endMin: number
  documentId?: string
  title?: string
  own?: boolean // блок нашего движка (noonaKey 'own|…') — управляем из календаря
  // ключи серии: own-серия делит noonaKey; зеркальная rrule-серия делит noonaBlockedId
  noonaKey?: string | null
  noonaBlockedId?: string | null
  createdAt?: string | null // когда блок заведён (Strapi createdAt)
  createdByName?: string | null // имя админа-создателя (только own-блоки движка)
  // подтверждение владельцем: блок администратора занимает время только после approved.
  // Легаси-строки и зеркальные Noona-блоки поля не имеют → трактуем как approved.
  approval?: BlockApproval
  approvedByName?: string | null
  // блок планового графика мастера (s218, noonaKey 'own|plan|<personal>') — правится
  // только в модуле «График мастеров», из календаря read-only
  plan?: boolean
  // предложение правки действующего блока администратором (s218) — блок работает
  // по-старому, пока руководство не согласует
  proposed?: { startMin: number; endMin: number; title: string; by: string } | null
}

/** Префикс ключа блоков планового графика (s218). */
export const PLAN_BLOCK_PREFIX = 'own|plan|'

export interface MasterColumn {
  id: string // id мастера (personal.noonaEmployeeId — стабильный ключ в нашей БД) или дата (неделя)
  name: string
  employeeDocId?: string // personal.documentId — для write-операций движка
  date?: string // дата колонки (день = дата вида, неделя = своя на колонку)
  tier?: 'senior' | 'junior' // junior → фиолетовые карточки броней
  bookings: CalendarBooking[]
  blocks: BlockedRange[]
  showNow?: boolean // рисовать линию текущего времени в этой колонке
}

// Мастер-колонка календаря — та же форма, что у общего загрузчика мастеров.
export type CalendarEmployee = ActivePersonal

export interface CalendarDay {
  openMin: number
  closeMin: number
  columns: MasterColumn[]
}

// Минуты от полуночи в часовом поясе Праги (сервер/браузер-независимо)
const isoToMin = isoToMinPrague

const DEFAULT_OPEN = 9 * 60
const DEFAULT_CLOSE = 20 * 60

// Формы записей расписания живут в lib/mirror (там же их читают «Загрузка» и
// «Окна»). Здесь календарю нужны те же поля ПЛЮС подтверждение владельцем и
// авторство — поэтому не вторая копия, а расширение общей формы.
interface CalendarTimeBlock extends MirrorTimeBlock {
  noonaBlockedId?: string | null
  createdAt?: string | null
  createdByName?: string | null
  approvalStatus?: BlockApproval | null
  approvedByName?: string | null
  proposedStartsAt?: string | null
  proposedEndsAt?: string | null
  proposedTitle?: string | null
  proposedByName?: string | null
}

// Активные мастера из НАШЕЙ базы (personal) — общий загрузчик lib/personals.
// Ключ колонки = noonaEmployeeId; порядок = personal.calendarOrder, fallback алфавит.
export const fetchEmployees = fetchActivePersonals

// Сохранение порядка колонок: personal.calendarOrder пишется в ОБЕ версии
// (draft + published — календарь читает published; паттерн каталога s101).
// Мутации идут через admin-Axios (интерсептор подставляет токен сессии на PUT).
// ⚠️ Мастера пишутся ПАРАЛЛЕЛЬНО, а две версии одного мастера — по-прежнему
// последовательно. Раньше цикл был полностью последовательным: 19 мастеров = 38
// запросов один за другим, и модал «Pořadí» висел несколько секунд на ровном месте.
// Записи независимы (у каждого мастера своя строка), поэтому порядок между
// мастерами не важен; порядок draft → published внутри мастера сохранён как был.
export async function saveEmployeesOrder(items: { docId: string; order: number }[]): Promise<void> {
  await Promise.all(
    items.map(async (it) => {
      await Axios.put(`/api/personals/${it.docId}`, { data: { calendarOrder: it.order } })
      await Axios.put(`/api/personals/${it.docId}?status=published`, {
        data: { calendarOrder: it.order },
      })
    }),
  )
}

// История клиента: все его брони (прошлые + будущие) для секции в drawer.
// Матч по client.documentId (стабильно), фолбэк по имени если связи нет (импорт).
export interface ClientHistoryItem {
  documentId: string
  date: string
  startsAt: string | null
  status: CalendarBooking['status']
  employeeNameRaw: string
  services: CalendarService[] | null
  totalPrice: number | null
}

// Роль master видит только СВОИ визиты с этим клиентом. Ограничение ставит
// СЕРВЕР (`/engine/admin/clients/history`): раньше оно было фильтром в query,
// то есть снималось из DevTools вместе с ценами чужих визитов.
export async function fetchClientHistory(opts: {
  clientDocId?: string | null
  clientName?: string | null
}): Promise<ClientHistoryItem[]> {
  if (!opts.clientDocId && !opts.clientName) return []
  // Фильтр «только свои визиты» больше НЕ строится здесь: мастеру его ставит
  // сервер. Раньше ограничение жило в query, то есть снималось из DevTools.
  const res = (await engineClientHistory({
    clientDocId: opts.clientDocId || undefined,
    clientName: opts.clientName || undefined,
  })) as ClientHistoryItem[]
  return res || []
}

// Расписание дня из нашей БД: часы салона (salon-hour) + блоки мастеров (time-block).
// Нет salon-hour на дату → дефолтное окно, без блоков (движок будет владеть часами).
async function fetchSchedule(
  dateStr: string,
): Promise<{ openMin: number; closeMin: number; blocksByEmp: Map<string, BlockedRange[]> }> {
  const [hourRes, blockRes] = await Promise.all([
    Axios.get(`/api/salon-hours?filters[date][$eq]=${dateStr}`, { headers: authHeaders() }) as Promise<
      MirrorSalonHour[]
    >,
    Axios.get(`/api/time-blocks?filters[date][$eq]=${dateStr}&pagination[pageSize]=300`, {
      headers: authHeaders(),
    }) as Promise<CalendarTimeBlock[]>,
  ])
  const hour = (hourRes || [])[0]

  let openMin = DEFAULT_OPEN
  let closeMin = DEFAULT_CLOSE
  if (hour?.openMin != null && hour?.closeMin != null) {
    openMin = hour.openMin
    closeMin = hour.closeMin
  }
  const blocksByEmp = new Map<string, BlockedRange[]>()
  for (const b of blockRes || []) {
    const s = isoToMin(b.startsAt)
    const e = isoToMin(b.endsAt)
    if (!b.noonaEmployeeId || s == null || e == null || e <= s) continue
    const arr = blocksByEmp.get(b.noonaEmployeeId) || []
    arr.push(toBlockedRange(b, s, e))
    blocksByEmp.set(b.noonaEmployeeId, arr)
  }
  return { openMin, closeMin, blocksByEmp }
}

const toBlockedRange = (b: CalendarTimeBlock, startMin: number, endMin: number): BlockedRange => ({
  startMin,
  endMin,
  documentId: b.documentId,
  title: b.title || undefined,
  own: String(b.noonaKey || '').startsWith('own|'),
  noonaKey: b.noonaKey,
  noonaBlockedId: b.noonaBlockedId ?? null,
  createdAt: b.createdAt ?? null,
  createdByName: b.createdByName ?? null,
  approval: b.approvalStatus || 'approved',
  approvedByName: b.approvedByName ?? null,
  plan: String(b.noonaKey || '').startsWith(PLAN_BLOCK_PREFIX),
  proposed: proposedOf(b),
})

// Предложение правки (s218): минуты считаются так же, как у самого блока
const proposedOf = (b: CalendarTimeBlock): BlockedRange['proposed'] => {
  if (!b.proposedStartsAt || !b.proposedEndsAt) return null
  const s = isoToMin(b.proposedStartsAt)
  const e = isoToMin(b.proposedEndsAt)
  if (s == null || e == null) return null
  return { startMin: s, endMin: e, title: b.proposedTitle || b.title || '', by: b.proposedByName || '' }
}

// Скидки bitchcard (`redemptionKc`) приходят прямо в ответе движка — отдельного
// запроса к `/api/redemptions` больше нет. Так и на один запрос меньше, и мастеру
// не видны суммы скидок по чужим броням (коллекция ему теперь вообще закрыта).

// Занятые интервалы колонки (для подсказки «служба se nevejde» в модале новой брони).
// Только active-брони + блоки блокируют слот — движок конфликтует ровно по ним
// (cancelled/checkedOut/noshow НЕ блокируют, дозапись поверх них допустима).
export function busyIntervals(col: MasterColumn): { startMin: number; endMin: number }[] {
  const out: { startMin: number; endMin: number }[] = []
  for (const b of col.bookings) {
    if (b.status !== 'active') continue
    // интерная бронь времени не занимает — иначе подсказка врала бы «obsazeno»
    // ровно там, куда клиента записать МОЖНО (сервер этот слот отдаёт свободным)
    if (isInternalBooking(b)) continue
    const s = isoToMin(b.startsAt)
    const e = isoToMin(b.endsAt)
    if (s != null && e != null && e > s) out.push({ startMin: s, endMin: e })
  }
  for (const bl of col.blocks) {
    if (bl.approval && bl.approval !== 'approved') continue
    out.push({ startMin: bl.startMin, endMin: bl.endMin })
  }
  return out
}

// `knownEmployees` — уже загруженный страницей список мастеров. Без него функция
// тянула `/api/personals` сама, а страница грузит его и для селектора недели: на
// старте календаря личные карточки запрашивались ТРИЖДЫ, и ещё раз на каждом тике
// polling'а (каждые 25 с), хотя состав мастеров за это время не меняется.
// Пустой/не переданный список → старое поведение (сам сходит за мастерами), чтобы
// сбой загрузки списка на странице не оставлял день без колонок.
export async function fetchCalendarDay(
  dateStr: string,
  knownEmployees?: CalendarEmployee[],
): Promise<CalendarDay> {
  const [bookingsRes, employees, schedule] = await Promise.all([
    // 🟥 Не `/api/bookings` напрямую: ручка движка режет данные по роли, и
    // мастеру контакты клиентов и деньги чужих броней просто не приезжают
    // (раньше они лежали в браузере, а скрывал их только рендер).
    engineCalendarDay(dateStr) as Promise<CalendarBooking[]>,
    knownEmployees?.length ? Promise.resolve(knownEmployees) : fetchEmployees(),
    fetchSchedule(dateStr),
  ])

  const bookings = bookingsRes || []
  let { openMin, closeMin } = schedule
  const { blocksByEmp } = schedule

  // Брони по мастеру (по noonaEmployeeId зеркала)
  const bookingsByEmp = new Map<string, CalendarBooking[]>()
  const orphan: CalendarBooking[] = []
  for (const bk of bookings) {
    if (bk.noonaEmployeeId && employees.some((e) => e.id === bk.noonaEmployeeId)) {
      const arr = bookingsByEmp.get(bk.noonaEmployeeId) || []
      arr.push(bk)
      bookingsByEmp.set(bk.noonaEmployeeId, arr)
    } else {
      orphan.push(bk)
    }
  }

  const isToday = todayStrPrague() === dateStr
  const columns: MasterColumn[] = employees.map((e) => ({
    id: e.id,
    name: e.name,
    employeeDocId: e.docId,
    date: dateStr,
    tier: e.tier,
    bookings: bookingsByEmp.get(e.id) || [],
    blocks: blocksByEmp.get(e.id) || [],
    showNow: isToday,
  }))

  // Брони бывших сотрудников (нет в списке активных) — отдельной колонкой (read-only)
  if (orphan.length) {
    const byName = new Map<string, CalendarBooking[]>()
    for (const b of orphan) {
      const key = b.employeeNameRaw || 'Bývalý mistr'
      const arr = byName.get(key) || []
      arr.push(b)
      byName.set(key, arr)
    }
    for (const [name, list] of byName) {
      columns.push({ id: `orphan:${name}`, name, date: dateStr, bookings: list, blocks: [], showNow: isToday })
    }
  }

  // Расширить окно под брони/блоки за его пределами
  for (const col of columns) {
    for (const b of col.bookings) {
      const s = isoToMin(b.startsAt)
      const e = isoToMin(b.endsAt)
      if (s != null) openMin = Math.min(openMin, s)
      if (e != null) closeMin = Math.max(closeMin, e)
    }
    for (const bl of col.blocks) {
      openMin = Math.min(openMin, bl.startMin)
      closeMin = Math.max(closeMin, bl.endMin)
    }
  }
  openMin = Math.floor(openMin / 60) * 60
  closeMin = Math.ceil(closeMin / 60) * 60

  return { openMin, closeMin, columns }
}

// Лейн-паковка пересекающихся броней внутри колонки (side-by-side)
export interface PositionedBooking {
  booking: CalendarBooking
  startMin: number
  endMin: number
  lane: number
  lanes: number
}

export function packColumn(bookings: CalendarBooking[]): PositionedBooking[] {
  const items = bookings
    .map((b) => ({ b, s: isoToMin(b.startsAt), e: isoToMin(b.endsAt) }))
    .filter((x): x is { b: CalendarBooking; s: number; e: number } => x.s != null && x.e != null && x.e > x.s)
    .sort((a, b) => a.s - b.s || a.e - b.e)

  const result: PositionedBooking[] = []
  let cluster: typeof items = []
  let clusterEnd = -1

  // приоритет слоя внутри пересечения: активная КЛИЕНТСКАЯ бронь всегда сверху
  // (lane 0, во всю ширину и читаема), отменённые/noshow уходят под неё и выглядывают
  // сзади. Интерная бронь активна, но время не занимает и клиент на неё пишется
  // поверх — поэтому она идёт СРАЗУ ПОД клиентской (0.5), а не рядом с ней.
  const statusRank = (b: CalendarBooking) =>
    b.status === 'active' ? (isInternalBooking(b) ? 0.5 : 0) : b.status === 'checkedOut' ? 1 : b.status === 'noshow' ? 2 : 3

  const flush = () => {
    if (!cluster.length) return
    const laneEnds: number[] = []
    // порядок назначения lane: сначала активные (получат меньший lane), затем по
    // времени начала; кластеризация выше идёт по времени старта и не ломается
    const ordered = [...cluster].sort((a, b) => statusRank(a.b) - statusRank(b.b) || a.s - b.s || a.e - b.e)
    const placed = ordered.map((it) => {
      let lane = laneEnds.findIndex((end) => end <= it.s)
      if (lane === -1) {
        lane = laneEnds.length
        laneEnds.push(it.e)
      } else {
        laneEnds[lane] = it.e
      }
      return { it, lane }
    })
    const lanes = laneEnds.length
    for (const { it, lane } of placed) {
      result.push({ booking: it.b, startMin: it.s, endMin: it.e, lane, lanes })
    }
    cluster = []
    clusterEnd = -1
  }

  for (const it of items) {
    if (cluster.length && it.s >= clusterEnd) flush()
    cluster.push(it)
    clusterEnd = Math.max(clusterEnd, it.e)
  }
  flush()
  return result
}

// 'YYYY-MM-DD' сегодня в Праге
export const todayStrPrague = todayYmd

// Текущее время в минутах от полуночи (Прага) — позиция линии now
export { nowMinPrague }

// ── Недельный вид: неделя ОДНОГО мастера, колонки = дни ──

export async function fetchWeekEmployees(): Promise<CalendarEmployee[]> {
  return fetchEmployees()
}

// monday = 'YYYY-MM-DD' (Пн)
export async function fetchCalendarWeek(
  monday: string,
  employee: CalendarEmployee,
): Promise<CalendarDay> {
  const days: string[] = []
  for (let i = 0; i < 7; i++) days.push(addDaysYmd(monday, i))
  const sunday = days[6]

  const [bookingsRes, hoursRes, blocksRes] = await Promise.all([
    engineCalendarWeek(monday, sunday, employee.id) as Promise<CalendarBooking[]>,
    Axios.get(`/api/salon-hours?filters[date][$gte]=${monday}&filters[date][$lte]=${sunday}&pagination[pageSize]=10`, {
      headers: authHeaders(),
    }) as Promise<MirrorSalonHour[]>,
    Axios.get(
      `/api/time-blocks?filters[date][$gte]=${monday}&filters[date][$lte]=${sunday}&filters[noonaEmployeeId][$eq]=${employee.id}&pagination[pageSize]=100`,
      { headers: authHeaders() },
    ) as Promise<CalendarTimeBlock[]>,
  ])

  const bookings = bookingsRes || []
  const bookingsByDate = new Map<string, CalendarBooking[]>()
  for (const b of bookings) {
    const arr = bookingsByDate.get(b.date) || []
    arr.push(b)
    bookingsByDate.set(b.date, arr)
  }
  const blocksByDate = new Map<string, BlockedRange[]>()
  for (const bl of blocksRes || []) {
    const s = isoToMin(bl.startsAt)
    const e = isoToMin(bl.endsAt)
    if (s == null || e == null || e <= s) continue
    const arr = blocksByDate.get(bl.date) || []
    arr.push(toBlockedRange(bl, s, e))
    blocksByDate.set(bl.date, arr)
  }

  let openMin = DEFAULT_OPEN
  let closeMin = DEFAULT_CLOSE
  const hours = hoursRes || []
  const opens = hours.map((h) => h.openMin).filter((v): v is number => v != null)
  const closes = hours.map((h) => h.closeMin).filter((v): v is number => v != null)
  if (opens.length && closes.length) {
    openMin = Math.min(...opens)
    closeMin = Math.max(...closes)
  }

  const today = todayStrPrague()
  const columns: MasterColumn[] = days.map((date) => {
    const [y, m, d] = date.split('-').map(Number)
    const wd = WEEKDAYS_CS[new Date(y, m - 1, d).getDay()]
    return {
      id: date,
      name: `${wd} ${d}.${m}.`,
      employeeDocId: employee.docId,
      date,
      tier: employee.tier,
      bookings: bookingsByDate.get(date) || [],
      blocks: blocksByDate.get(date) || [],
      showNow: date === today,
    }
  })

  for (const col of columns) {
    for (const b of col.bookings) {
      const s = isoToMin(b.startsAt)
      const e = isoToMin(b.endsAt)
      if (s != null) openMin = Math.min(openMin, s)
      if (e != null) closeMin = Math.max(closeMin, e)
    }
    for (const bl of col.blocks) {
      openMin = Math.min(openMin, bl.startMin)
      closeMin = Math.max(closeMin, bl.endMin)
    }
  }
  openMin = Math.floor(openMin / 60) * 60
  closeMin = Math.ceil(closeMin / 60) * 60

  return { openMin, closeMin, columns }
}

// ── Кто в этот день администратор ────────────────────────────────────────────
// Источник — коллекция shift («Рабочие смены»): плановый график, который админы
// ведут ЗАРАНЕЕ, по одной записи на неделю (from = понедельник, days.monday…sunday
// = имя дежурного, напр. «Вика»/«Оля»).
//
// Почему НЕ work-time («Рабочие часы»): та запись создаётся по факту, в конце
// смены (проверено на проде: created_at 16:30–20:50 того же дня) → днём, когда
// эта инфа и нужна, её ещё нет. График же лежит заранее.
//
// status=draft — отдаёт черновую версию ВСЕХ документов, т.е. и уже закрытые
// недели, и ещё не опубликованный будущий график. Без явного Bearer (PII нет).

export type AdminRoster = Record<string, string> // 'YYYY-MM-DD' → имя дежурного

const DAY_KEYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const

interface RawShift {
  from: string
  days?: Partial<Record<(typeof DAY_KEYS)[number], string | null>> | null
}

// График недели, в которую попадает monday (= результат mondayOf).
// Матчим по `from` (у всех записей это понедельник), а НЕ по диапазону from..to:
// поле `to` местами заполнено с опечаткой (есть запись с to === from).
export async function fetchAdminRoster(monday: string): Promise<AdminRoster> {
  try {
    const res = (await Axios.get(
      `/api/shifts?filters[from][$eq]=${monday}&fields[0]=from&populate=days&pagination[pageSize]=5&status=draft`,
    )) as RawShift[]
    const days = (res || [])[0]?.days
    if (!days) return {}
    const roster: AdminRoster = {}
    for (let i = 0; i < 7; i++) {
      const dateStr = addDaysYmd(monday, i)
      const name = (days[DAY_KEYS[dowOfYmd(dateStr)]] || '').trim()
      if (name) roster[dateStr] = name
    }
    return roster
  } catch {
    return {} // график — вспомогательная инфа, календарь из-за неё не роняем
  }
}
