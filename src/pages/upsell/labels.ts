// Подписи и тексты модуля «Дозаписи» — отдельно от компонентов
// (react-refresh запрещает файлу с компонентами экспортировать ещё и константы).
import { kc } from '../../utils/money'
import type {
  UpsellManualOutcome,
  UpsellMode,
  UpsellOffer,
  UpsellReportOutcome,
  UpsellService,
  UpsellState,
} from './fetch/upsellApi'

/** Якорь секции «Мои дозаписи за месяц» — ссылка «Список» из полосы месяца. */
export const MINE_SECTION_ID = 'upsell-month'

export const MODE_LABEL: Record<UpsellMode, string> = { after: 'hned po', before: 'před' }

export const STATE_LABEL: Record<UpsellState, string> = {
  awaiting_visit: 'čeká na návštěvu',
  awaiting_confirmation: 'čeká na potvrzení',
  confirmed: 'potvrzeno',
  cancelled: 'zrušena',
  no_commission: 'bez provize',
}

/** Результат предложения (s199). Ключи совпадают с серверными. */
export const OUTCOME_LABEL: Record<UpsellReportOutcome, string> = {
  booked: 'Dozapsán',
  site: 'Dozápis z webu',
  declined: 'Odmítnuto',
  not_offered: 'Nenabídnuto',
  missing: 'Neoznačeno',
}

/** Порядок причин — как в кнопках. Ключи хранит сервер (UPSELL_RESULT_REASONS). */
export const RESULT_REASONS: Record<UpsellManualOutcome, { key: string; label: string }[]> = {
  declined: [
    { key: 'no_time', label: 'Nemá čas' },
    { key: 'price', label: 'Drahé' },
    { key: 'not_interested', label: 'Nemá zájem' },
    { key: 'own_master', label: 'Má svého mastera' },
    { key: 'later', label: 'Objedná se později sama' },
    { key: 'other', label: 'Jiné' },
  ],
  not_offered: [
    { key: 'no_slots', label: 'Nebyla volná okna' },
    { key: 'client_busy', label: 'Nevhodná chvíle' },
    { key: 'admin_busy', label: 'Nestihla jsem — hodně práce' },
    { key: 'client_left', label: 'Klient už odešel' },
    { key: 'other', label: 'Jiné' },
  ],
}

export const reasonLabel = (outcome: string, reason: string | null): string =>
  (reason && RESULT_REASONS[outcome as UpsellManualOutcome]?.find((r) => r.key === reason)?.label) || reason || ''

/** Чешское склонение по числу (1 / 2–4 / остальные): plural(3, ['master', 'masteři', 'masterů']). */
export const plural = (n: number, forms: [string, string, string]): string => {
  const a = Math.abs(n)
  return a === 1 ? forms[0] : a >= 2 && a <= 4 ? forms[1] : forms[2]
}

/** «2 volní masteři» — подпись в заголовке группы режима. */
export const freeMastersLabel = (n: number): string =>
  `${n} ${plural(n, ['volný master', 'volní masteři', 'volných masterů'])}`

/** «3 dozápisy» — подпись в полосе месяца. */
export const upsellCountLabel = (n: number): string => `${n} ${plural(n, ['dozápis', 'dozápisy', 'dozápisů'])}`

/** Инициалы клиента для аватара: «Tereza Nováková» → «TN». */
export const initials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const s = parts
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
  return s || '?'
}

/** Текст подтверждения перед дозаписью — всё, что уйдёт в бронь, одним взглядом. */
export const confirmText = (clientName: string, offer: UpsellOffer, svc: UpsellService): string =>
  [
    `Dopsat dozápis pro ${clientName}?`,
    '',
    `${svc.title} · ${offer.employeeName}`,
    `${svc.startTime}–${svc.endTime} (${MODE_LABEL[offer.mode]})`,
    `Cena pro klienta: ${kc(svc.discountedPrice)} (místo ${kc(svc.price)})`,
    `Pro vás: +${kc(svc.commissionKc)}`,
  ].join('\n')
