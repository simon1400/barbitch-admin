import { makeApiFetch } from '../../../lib/apiFetch'
// Клиент админских ручек движка бронирования (/api/engine/admin/*) + каталог
// salon-service + поиск клиентов. Мутации движка идут ЧИСТЫМ fetch с admin-jwt
// (userJwt из localStorage): Axios-интерсептор admin-апки принудительно подменяет
// Authorization на токен сессии для POST/PATCH/DELETE и разворачивает
// res.data.data — для engine-ответов не годится.

import { Axios } from '../../../lib/api'
import { authHeaders } from '../../../lib/authHeaders'
import { clientSearchFilters, type ClientSearchHit } from '../../../lib/clientSearch'
import type { BookingStatus } from '../../../lib/bookingStatus'
import type { PriceBasis } from '../../../lib/verifyFlags'
import type { CalendarBooking } from './calendarDay'
import type { PlanRequest } from '../../schedule/fetch/schedule'
import type { EetVisitState } from '../../../lib/eet'



// ── ошибки движка ──

// Человеческие сообщения по кодам движка
const CODE_MESSAGES: Record<string, string> = {
  slot_taken: 'Termín je již obsazený (mistr má v tuto dobu rezervaci nebo blok).',
  blacklisted: 'Klient je na blacklistu.',
  unauthorized: 'Přihlášení vypršelo — přihlaste se znovu.',
  employee_service_mismatch: 'Mistr tuto službu nedělá.',
  phone_required: 'Chybí platné telefonní číslo klienta — zkontrolujte pole Telefon.',
  // лояльность bitchcard (walk-in)
  loyalty_disabled: 'Věrnostní program není zapnutý.',
  redemption_not_found: 'Kód slevy nenalezen u klienta této rezervace.',
  redemption_unavailable: 'Sleva už byla uplatněna nebo vypršela.',
  booking_has_redemption: 'Na rezervaci už je uplatněna sleva bitchcard — slevy nelze kombinovat.',
  booking_has_discount: 'Na rezervaci už je sleva za dozápis — slevy nelze kombinovat.',
  booking_not_active: 'Slevu lze uplatnit jen na aktivní rezervaci.',
  reward_not_earned: 'Klient zatím na tuto slevu nemá nárok (nedosáhl prahu).',
  no_price: 'Rezervace nemá cenu — slevu není z čeho počítat.',
  no_client: 'Rezervace nemá připojeného klienta.',
  // скидка дозаписи (rebook, thank-you)
  rebook_discount_missing: 'Na rezervaci není sleva za dozápis.',
  discount_already_applied: 'Sleva už je uplatněná.',
  discount_not_applied: 'Sleva už je zrušená.',
  // закрытие визита («Uzavřít návštěvu»)
  already_checked_out: 'Návštěva už je uzavřená.',
  booking_not_closable: 'Zrušenou rezervaci nelze uzavřít.',
  money_required: 'Vyplňte cenu mistra i zisk salonu.',
  bad_money: 'Částky musí být čísla.',
  already_published: 'Směna je už uzavřená — záznam upravte ve Strapi.',
  checkout_not_found: 'Záznam o návštěvě nenalezen.',
  not_booking_linked: 'Záznam není napojen na rezervaci.',
  voucher_not_found: 'Voucher nenalezen.',
  voucher_not_paid: 'Voucher není zaplacený.',
  voucher_refunded: 'Za voucher byly vráceny peníze — už neplatí.',
  client_required: 'U rezervace chybí jméno klientky.',
  employee_required: 'U rezervace chybí mistrová.',
  // подтверждение блоков владельцем
  owner_only: 'Schvalovat bloky může jen majitel.',
  // плановый график мастеров (s218)
  plan_block: 'Blok je z plánu směn — změňte ho v modulu „Plán směn“.',
  engine_only: 'Změny bloků jen přes kalendář nebo plán směn.',
  block_not_found: 'Blok nenalezen — možná už byl smazán.',
  bad_approval_status: 'Neplatný stav schválení.',
}

const engineFetch = makeApiFetch('/api', CODE_MESSAGES, (status) => `Chyba ${status}`)

// ── день календаря ──

// Брони дня. Ходим через движок, а НЕ напрямую в /api/bookings: сервер режет
// по роли (мастеру не отдаёт контакты клиентов и деньги чужих броней).
// Тип ответа намеренно `unknown[]` — форму описывает CalendarBooking в
// calendarDay.ts, дублировать её здесь незачем.
export const engineCalendarDay = (date: string) =>
  engineFetch<unknown[]>('GET', `/engine/admin/calendar/day?date=${encodeURIComponent(date)}`)

// Неделя одного мастера. Мастеру сервер подставит его собственного независимо
// от того, что ушло в параметре.
export const engineCalendarWeek = (monday: string, sunday: string, employeeId: string) =>
  engineFetch<unknown[]>(
    'GET',
    `/engine/admin/calendar/week?monday=${encodeURIComponent(monday)}&sunday=${encodeURIComponent(
      sunday,
    )}&employee=${encodeURIComponent(employeeId)}`,
  )

// Кабинет мастера (s229): своя карточка с услугами, штрафы, доплаты, выплаты за период.
// Чья — решает СЕРВЕР (связь учётки с карточкой): раньше браузер сам ставил фильтр по
// имени в /api/penalties и т. п., и мастер мог снять его и прочитать деньги коллег.
// Строки — те же, что приходили из REST; расчёт остаётся в works.ts.
export interface EngineMyMonth {
  personal: {
    name: string
    noonaEmployeeId: string | null
    offersDone: { id: number; date: string; clientName: string; staffSalaries: string; tip: string }[]
  } | null
  penalties: { sum: string }[]
  extra: { id: number; sum: string; date: string; title: string }[]
  payrolls: { sum: string }[]
}
export const engineMyMonth = (from: string, to: string) =>
  engineFetch<EngineMyMonth>(
    'GET',
    `/engine/admin/my-month?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
  )

// История визитов клиента. Ограничение «только свои визиты» для мастера теперь
// на сервере — параметр employee отсюда не передаётся вовсе.
export const engineClientHistory = (opts: { clientDocId?: string; clientName?: string }) => {
  const q = opts.clientDocId
    ? `clientDocId=${encodeURIComponent(opts.clientDocId)}`
    : `clientName=${encodeURIComponent(opts.clientName || '')}`
  return engineFetch<unknown[]>('GET', `/engine/admin/clients/history?${q}`)
}

// ── мутации броней ──

interface EngineServiceItem {
  service: string // salon-service documentId
  variant?: string | null
  modifiers?: string[]
  priceOverride?: number | null
}

export interface EngineCreateBookingInput {
  employee: string // personal documentId
  date: string
  time: string
  services: EngineServiceItem[]
  clientDocId?: string
  client?: { name: string; phone: string; email?: string }
  priceOverride?: number | null
  comment?: string
  // чекбокс «отправить potvrzení» — письмо клиенту (только e-mail, без Telegram салону)
  notify?: boolean
  // «Interní rezervace» (s203): запись сотрудника, время мастера не занимает.
  // Клиент при этом НЕ передаётся и не создаётся — вместо него internalFor
  // (documentId активного personal, кого обслуживают).
  internal?: boolean
  internalFor?: string
}

export const engineCreateBooking = (input: EngineCreateBookingInput) =>
  engineFetch<{ bookingId: string }>('POST', '/engine/admin/bookings', input)

export interface EnginePatchInput {
  date?: string
  time?: string
  employee?: string // personal documentId
  status?: BookingStatus
  // «клиент dorazil» — промежуточный шаг перед checkedOut (Proběhla)
  arrived?: boolean
  comment?: string
  totalPrice?: number
  // смена услуги: новый снапшот services + пересчёт цены/длительности на сервере
  serviceItems?: EngineServiceItem[]
  // чекбокс «уведомить клиента» — письмо об отмене (сервер учитывает только при status=cancelled)
  notify?: boolean
  // чекбокс «уведомить клиента» при переносе — письмо с новыми деталями (только при date/time/employee)
  notifyClient?: boolean
  // кастомный лейбл (снапшот из справочника booking-label); null → снять
  label?: { name: string; color: string } | null
  // перенос дозаписи на ДРУГОЙ день по умолчанию снимает −15 % за дозапись
  // (движок, s201); true — админ решил скидку оставить (переносим по вине салона)
  keepRebookDiscount?: boolean
  // бесплатная коррекция (s210): признак + исходный визит (documentId брони или null)
  korekce?: boolean
  korekceOf?: string | null
}

// Итог пересчёта цены при смене мастера senior↔junior (движок считает по снапшоту
// услуг брони). null — мастера не меняли; applied:false — пересчёт пропущен (reason)
export interface EngineRepricing {
  applied: boolean
  tier: 'senior' | 'junior'
  from?: number
  to?: number
  reason?: 'price_override' | 'no_snapshot'
}

// Пересчёт применённой скидки (bitchcard / −15 % за дозапис) при смене состава
// услуг: движок считает её от НОВОЙ суммы и возвращает итог (s174).
interface EngineDiscountReprice {
  kind: 'bitchcard' | 'rebook'
  label: string
  code: string | null
  totalPrice: number
  discountKc: number
  fullPrice: number
  from: number | null
}

// Ответ = обновлённый документ брони (движок возвращает findOne после патча)
export interface EnginePatchResult {
  status: string
  arrived?: boolean
  services?: { title: string; price: number | null; durationMin: number | null }[] | null
  totalPrice?: number | null
  startsAt?: string | null
  endsAt?: string | null
  repricing?: EngineRepricing | null
  discountReprice?: EngineDiscountReprice | null
  korekce?: boolean | null
  korekceOf?: CalendarBooking['korekceOf']
}

export const enginePatchBooking = (bookingDocId: string, patch: EnginePatchInput) =>
  engineFetch<EnginePatchResult>('PATCH', `/engine/admin/bookings/${bookingDocId}`, patch)

// Полное удаление брони (корзина в drawer) — ЖЁСТКИЙ delete, не отмена
export const engineDeleteBooking = (bookingDocId: string) =>
  engineFetch<{ deleted: number }>('DELETE', `/engine/admin/bookings/${bookingDocId}`)

// ── лояльность bitchcard (walk-in флоу в drawer) ──

export interface BookingRedemption {
  documentId: string
  status: 'available' | 'used' | 'expired'
  code: string | null
  cardYear: number
  expiresAt: string | null
  usedInBookingDocId: string | null
  discountKc: number | null
  reward: {
    title: string
    thresholdKc: number
    discountType: 'percent' | 'fixed' | 'voucher'
    discountValue: number
  }
}

// Прогресс копилки клиента за текущий карточный год: сколько утрачено и сколько
// до следующей награды трека (voucher-бонус в next не считается — сюрприз).
export interface LoyaltyProgress {
  cardYear: number
  balanceKc: number
  nextReward: { title: string; thresholdKc: number; remainingKc: number } | null
}

// Награды клиента брони: available + применённая к ЭТОЙ брони + прогресс копилки.
// enabled:false → программа выключена (LOYALTY_ENABLED) — карточку не показываем.
// progress отсутствует у старого бэкенда (до деплоя Strapi) → optional.
export const fetchBookingRedemptions = (bookingDocId: string) =>
  engineFetch<{ enabled: boolean; redemptions: BookingRedemption[]; progress?: LoyaltyProgress | null }>(
    'GET',
    `/engine/admin/bookings/${bookingDocId}/redemptions`,
  )

export interface ApplyRedemptionResult {
  applied: boolean
  code: string
  reward: { title: string; discountType: string; discountValue: number }
  discountKc: number
  totalPrice: number
  originalPrice: number
}

// Применить код с карточки клиентки: скидка на totalPrice + redemption used (транзакция)
export const engineApplyRedemption = (bookingDocId: string, code: string) =>
  engineFetch<ApplyRedemptionResult>('POST', `/engine/admin/bookings/${bookingDocId}/redemption`, {
    code,
  })

// Снять скидку (ошибочный ввод): redemption → available, цена восстанавливается
export const engineReleaseRedemption = (bookingDocId: string) =>
  engineFetch<{ released: number; code?: string; discountKc?: number }>(
    'DELETE',
    `/engine/admin/bookings/${bookingDocId}/redemption`,
  )

// ── закрытие визита («Uzavřít návštěvu», D2) ──

// Запись «Оказанная услуга», созданная чекаутом из календаря (черновик; публикует
// её закрытие смены — тогда published:true и правки уходят в Strapi CM).
export interface VisitCheckout {
  documentId: string
  clientName: string
  date: string
  time: string | null
  staffSalaries: string
  salonSalaries: string
  tip: string | null
  sale: string | null
  cash: boolean
  internal: boolean
  comment: string
  verify: string
  verifyFlags: string[]
  // 💰 разница ручной цены (s203); null у записей до внедрения
  manualDeltaKc?: number | null
  // причина ручного занижения цены (s241); null — не выбрана (старые записи) или цена не занижена
  priceBasis?: PriceBasis | null
  // перенос доли (s210): json у записи коррекции, аккумуляторы у исходной
  korekce?: KorekceTransfer | null
  korekceStaffOutKc?: number | null
  korekceSalonAdjKc?: number | null
  korekceBaseUsedKc?: number | null
  published: boolean
  personalName: string
  voucher: {
    documentId: string
    idVoucher: string
    sum: string
    /** s274: voucher na konkrétní službu (web); null = na částku */
    serviceName?: string | null
  } | null
}

// Подсказка расчёта для формы (НЕ автозаполнение — суммы вводит админ руками):
// fullPrice = Σ услуг брони (у юниора — юниор-цена), paidExpected = totalPrice
// (уже со скидками дозаписи/bitchcard), mustStaff = fullPrice × rate.
export interface VisitCheckoutHint {
  fullPrice: number
  paidExpected: number
  systemDiscountKc: number
  // 💰 цена брони изменена руками (s203): оплата − Σ каталожных цен; < 0 занизили
  manualDeltaKc?: number | null
  // цена занижена руками (s241) → форма спрашивает причину; здесь база процента и
  // доля мастера для причины «меньшая работа» (fullPrice/mustStaff выше — каталожные)
  manualBasis?: { fullPrice: number; mustStaff: number } | null
  ratePercent: number
  mustStaff: number
  mustSalon: number
  // бронь интерная (s203): предзаполняет галку «Interní», салону 0
  internal?: boolean
  // бронь — бесплатная коррекция (s210): план переноса; null — не коррекция
  korekce?: KorekceHint | null
  // переносы С этого визита на коррекции (подсказка mustStaff уже с вычетом)
  korekceOut?: KorekceOutHint | null
}

// ── перенос доли при бесплатной коррекции (s210) ──

// Снимок переноса в json записи коррекции (strapi korekce-transfer.buildTransfer)
export interface KorekceTransfer {
  mode: 'record' | 'payroll' | 'same_master'
  pending?: boolean
  korekceDate: string
  master: string
  ratePercent: number
  originalDate: string
  originalMaster: string
  originalRatePercent: number
  originalServices?: string
  fullPrice: number
  baseKc: number
  staffOutKc: number
  staffInKc: number
  salonAdjKc: number
  payrollKc: number
}

export interface KorekceHint {
  status: 'ok' | 'no_link' | 'same_master' | 'paid' | 'not_korekce'
  mode: KorekceTransfer['mode'] | null
  originalClosed: boolean
  original: { bookingDocId: string; date: string; master: string; services: string; status: string } | null
  master: string | null
  date: string | null
  rateA: number | null
  rateB: number | null
  fullPrice: number | null
  usedBaseKc: number
  remainingBaseKc: number
  applied: KorekceTransfer | null
}

export interface KorekceOutHint {
  staffOutKc: number
  salonAdjKc: number
  baseUsedKc: number
  applied: boolean
  items: {
    spDocId: string
    korekceDate: string
    master: string
    baseKc: number
    staffOutKc: number
    staffInKc: number
    salonAdjKc: number
  }[]
}

export interface KorekceCandidate {
  documentId: string
  date: string
  startsAt: string | null
  status: string
  master: string
  services: string
  totalPrice: number | null
  hasRecord: boolean
}

// Визиты клиента за 14 дней до брони — селект «Korekce po návštěvě» (owner + admin)
export const fetchKorekceCandidates = (bookingDocId: string) =>
  engineFetch<{ items: KorekceCandidate[] }>('GET', `/engine/admin/bookings/${bookingDocId}/korekce-candidates`)

export interface VisitCheckoutInput {
  // EET: tržba už je zapsaná ručně v aplikaci MOJE eet → jen zaznamenat, neodesílat
  eetManual?: boolean
  staffSalaries: number | string
  salonSalaries: number | string
  tip?: number | string | null
  sale?: string | null
  cash?: boolean
  internal?: boolean
  voucherDocId?: string | null
  comment?: string | null
  // бесплатная коррекция (s210): «opravená část ceny» — суммы переноса считает сервер
  korekce?: { baseKc: number | string }
  // причина ручного занижения цены (s241)
  priceBasis?: PriceBasis
}

export const fetchVisitCheckout = (bookingDocId: string) =>
  engineFetch<{ checkout: VisitCheckout | null; hint: VisitCheckoutHint; eet?: EetVisitState | null }>(
    'GET',
    `/engine/admin/bookings/${bookingDocId}/checkout`,
  )

// Закрыть визит: создаёт черновик service-provided с линком на бронь + бронь → checkedOut
export const engineCheckout = (bookingDocId: string, input: VisitCheckoutInput) =>
  engineFetch<{ checkout: VisitCheckout; created: boolean; eet?: EetVisitState | null }>(
    'POST',
    `/engine/admin/bookings/${bookingDocId}/checkout`,
    input,
  )

// Правка сумм/галок закрытого визита (только пока смена не закрыта)
export const engineCheckoutPatch = (spDocId: string, input: Partial<VisitCheckoutInput>) =>
  engineFetch<{ checkout: VisitCheckout; updated: boolean; eet?: EetVisitState | null }>('PATCH', `/engine/admin/checkout/${spDocId}`, input)

// Отменить закрытие визита: запись удаляется, бронь возвращается в active
export const engineCheckoutDelete = (spDocId: string) =>
  engineFetch<{ deleted: boolean; bookingDocId: string | null }>('DELETE', `/engine/admin/checkout/${spDocId}`)

// Оплаченные, ещё не реализованные ваучеры — для селекта в форме закрытия визита
// (тот же фильтр, что в VoucherConfirmationPage и в relation-picker патче Fix 4)
export interface PayableVoucher {
  documentId: string
  idVoucher: string
  sum: string
  name: string
  for: string | null
  /** s274: voucher na konkrétní službu (web); null = na částku */
  serviceName?: string | null
  /** s275: `refunded` = peníze za voucher vráceny (Comgate) — neplatí */
  paymentStatus?: string | null
}

export const fetchPayableVouchers = async (): Promise<PayableVoucher[]> => {
  const res = await Axios.get<PayableVoucher[]>(
    '/api/vouchers?filters[dateRealized][$null]=true&filters[datePay][$notNull]=true&sort=dateOrder:desc&pagination[pageSize]=200',
  )
  // s275: ten samý zákaz hlídá i server (visit-close: voucher_refunded)
  return Array.isArray(res) ? res.filter((v) => v.paymentStatus !== 'refunded') : []
}

// ── скидка дозаписи (rebook −15%, thank-you) ──

export interface RebookDiscountResult {
  applied: boolean
  discountKc: number
  totalPrice: number | null
}

// Снять скидку дозаписи: цена брони возвращается к полной, скидка applied:false
export const engineRemoveRebookDiscount = (bookingDocId: string) =>
  engineFetch<RebookDiscountResult>('DELETE', `/engine/admin/bookings/${bookingDocId}/rebook-discount`)

// Вернуть ошибочно снятую скидку дозаписи (−discountKc от цены, applied:true)
export const engineRestoreRebookDiscount = (bookingDocId: string) =>
  engineFetch<RebookDiscountResult>('POST', `/engine/admin/bookings/${bookingDocId}/rebook-discount`)

// ── блоки времени ──

// Повтор блока: daily = каждый день до `until`; weekly = выбранные дни недели каждую
// неделю до `until` (weekday 0=Ne..6=So, как getUTCDay). Без recurrence — один блок.
export interface BlockRecurrence {
  freq: 'daily' | 'weekly'
  until: string // YYYY-MM-DD включительно
  weekdays?: number[]
}

export const engineCreateBlock = (input: {
  employee: string
  date: string
  startMin: number
  endMin: number
  title?: string
  recurrence?: BlockRecurrence
}) =>
  // approvalStatus: 'pending' — блок администратора ушёл на подтверждение владельцу
  engineFetch<{ documentId: string; count: number; approvalStatus?: 'approved' | 'pending' }>(
    'POST',
    '/engine/admin/blocks',
    input,
  )

// series=true → удалить все повторения серии (общий ключ группы)
export const engineDeleteBlock = (blockDocId: string, series = false) =>
  engineFetch<{ deleted: number }>('DELETE', `/engine/admin/blocks/${blockDocId}${series ? '?series=1' : ''}`)

// Блок, který čeká na schválení majitele (GET /engine/admin/blocks/pending)
export interface PendingBlock {
  documentId: string
  date: string
  startMin: number | null
  endMin: number | null
  title: string
  employeeName: string
  createdByName: string
  createdAt: string | null
  own: boolean
  seriesKey: string | null
  // 'change' — предложение правки действующего блока администратором (s218):
  // блок работает по-старому, в proposed* — что предлагают
  kind?: 'new' | 'change'
  proposedStartMin?: number | null
  proposedEndMin?: number | null
  proposedTitle?: string
  proposedByName?: string
}

// Список блоков, ждущих подтверждения (руководство; от сегодняшнего дня) +
// предложения изменений планового графика мастеров (s218)
export const fetchPendingBlocks = () =>
  engineFetch<{ items: PendingBlock[]; planRequests?: PlanRequest[] }>('GET', '/engine/admin/blocks/pending')

// Подтверждение/отклонение блока владельцем. series=true — вся серия повторений.
export const engineSetBlockApproval = (
  blockDocId: string,
  status: 'approved' | 'rejected',
  series = false,
) =>
  engineFetch<{ updated: number; status: 'approved' | 'rejected' }>(
    'POST',
    `/engine/admin/blocks/${blockDocId}/approval`,
    { status, series },
  )

// Правка одного конкретного блока: время в рамках его дня и/или название
export const enginePatchBlock = (blockDocId: string, patch: { startMin?: number; endMin?: number; title?: string }) =>
  engineFetch<{ documentId: string }>('PATCH', `/engine/admin/blocks/${blockDocId}`, patch)

// Сколько блоков в серии (own-серия делит noonaKey, зеркальная rrule — noonaBlockedId)
export async function fetchBlockSeriesCount(block: {
  own?: boolean
  noonaKey?: string | null
  noonaBlockedId?: string | null
}): Promise<number> {
  const filter = block.own
    ? block.noonaKey && `filters[noonaKey][$eq]=${encodeURIComponent(block.noonaKey)}`
    : block.noonaBlockedId && `filters[noonaBlockedId][$eq]=${encodeURIComponent(block.noonaBlockedId)}`
  if (!filter) return 1
  try {
    const res = (await Axios.get(`/api/time-blocks?${filter}&fields[0]=date&pagination[pageSize]=500`, {
      headers: authHeaders(),
    })) as unknown[]
    return Math.max(1, (res || []).length)
  } catch {
    return 1
  }
}

// ── каталог salon-service (чтение через Bearer strapi-token, кэш 5 мин) ──

export interface CatalogVariant {
  label: string
  priceDiff: number
  durationDiff: number
  description?: string | null
}
export interface CatalogModifier {
  key: string
  label: string
  priceDiff: number
  durationDiff: number
  group?: string | null
  description?: string | null
}
/**
 * Ограничение мастера по услуге (salon-service.restrictions, ставится в «Каталог услуг»).
 * null = разрешено всё, массив = белый список, [] = только базовая услуга.
 * В календаре это ПОДСКАЗКА: админ может записать клиента на что угодно.
 */
export interface CatalogRestriction {
  personalDocId: string
  allowedVariants: string[] | null
  allowedModifiers: string[] | null
}
export interface CatalogService {
  documentId: string
  title: string
  category: string
  categoryOrder: number
  order: number
  price: number
  durationMin: number
  variants: CatalogVariant[]
  modifiers: CatalogModifier[]
  restrictions?: CatalogRestriction[]
}

let catalogCache: { ts: number; data: CatalogService[] } | null = null

export async function fetchCatalog(force = false): Promise<CatalogService[]> {
  if (!force && catalogCache && Date.now() - catalogCache.ts < 5 * 60000) return catalogCache.data
  const res = (await Axios.get(
    `/api/salon-services?filters[active][$eq]=true&populate[variants]=true&populate[modifiers]=true&populate[restrictions]=true&sort[0]=categoryOrder:asc&sort[1]=order:asc&pagination[pageSize]=200`,
    { headers: authHeaders() },
  )) as CatalogService[]
  catalogCache = { ts: Date.now(), data: res || [] }
  return catalogCache.data
}

// Ограничение конкретного мастера по услуге (null = разрешено всё)
export function restrictionFor(
  svc: CatalogService | null,
  employeeDocId: string | null | undefined,
): CatalogRestriction | null {
  if (!svc || !employeeDocId) return null
  const r = (svc.restrictions || []).find((x) => x?.personalDocId === employeeDocId)
  if (!r) return null
  return {
    personalDocId: r.personalDocId,
    allowedVariants: Array.isArray(r.allowedVariants) ? r.allowedVariants.map(String) : null,
    allowedModifiers: Array.isArray(r.allowedModifiers) ? r.allowedModifiers.map(String) : null,
  }
}

// Цена/длительность комбинации (зеркало slots-core.computePricing; сервер пересчитает сам)
export const JUNIOR_DISCOUNT_PERCENT = 20
export function calcCombo(
  svc: CatalogService,
  variantLabel: string | null,
  modifierKeys: string[],
  tier: 'senior' | 'junior',
): { price: number; seniorPrice: number; durationMin: number } {
  const variant = variantLabel ? svc.variants.find((v) => v.label === variantLabel) : null
  const mods = svc.modifiers.filter((m) => modifierKeys.includes(m.key))
  const seniorPrice =
    svc.price + (variant?.priceDiff || 0) + mods.reduce((s, m) => s + (m.priceDiff || 0), 0)
  const durationMin =
    svc.durationMin + (variant?.durationDiff || 0) + mods.reduce((s, m) => s + (m.durationDiff || 0), 0)
  const price = tier === 'junior' ? Math.round(seniorPrice * (1 - JUNIOR_DISCOUNT_PERCENT / 100)) : seniorPrice
  return { price, seniorPrice, durationMin }
}

// ── поиск клиентов (автокомплит модала «+ Rezervace») ──

// Флаг blacklist ставится ТОЛЬКО через POST /client-dedupe/blacklist
// (setGroupBlacklist в global/fetch/clientDedupe) — с обязательной причиной (s208).
// Сырой PUT /api/clients с blacklisted отсюда больше не уходит.
export interface ClientHit extends ClientSearchHit {
  blacklisted: boolean
  blacklistReason?: string | null
  // сырое поле: показывать через clientNoteOf (lib/clientNote) — там строки слияния
  notes?: string | null
}

export async function searchClients(q: string, limit = 8): Promise<ClientHit[]> {
  const query = q.trim()
  // от одной буквы не ищем: подсказка вернула бы полсалона
  if (query.length < 2) return []
  const res = (await Axios.get(
    `/api/clients?${clientSearchFilters(query)}` +
      `&fields[0]=name&fields[1]=phone&fields[2]=email&fields[3]=blacklisted&fields[4]=blacklistReason&fields[5]=notes` +
      `&pagination[pageSize]=${limit}&sort=name:asc`,
    { headers: authHeaders() },
  )) as ClientHit[]
  return res || []
}
