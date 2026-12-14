import { Axios } from './api'
import { fetchAllPagesStrapi } from './strapiRest'

// Отписки клиенток от писем салона — общее для «Email kampaň» → «Odhlášení» и
// аналитики «Напоминания о визите» (s335; до этого жило только в ComebackTab).
// Флаг один на всё: client.reminderOptOut снимает с напоминаний, просьб об отзыве
// и рассылок (сервер проверяет его перед каждой отправкой).
// Журнал отписок по ссылке из письма — api::unsubscribe.unsubscribe-log (s271):
// пишет только сервер, REST — только чтение. Ручные отписки кнопкой туда не попадают.

export interface ClientBrief {
  documentId: string
  name: string
  email: string | null
  phone: string | null
  reminderOptOut?: boolean
}

export type UnsubscribeReason =
  | 'too_often'
  | 'not_interested'
  | 'not_coming'
  | 'other_salon'
  | 'never_signed'
  | 'other'

export interface UnsubscribeLog {
  id: number
  documentId: string
  clientDocId: string
  clientName: string | null
  email: string | null
  action: 'unsubscribe' | 'resubscribe'
  via: 'link' | 'one_click' | 'form' | null
  origin:
    | 'comeback'
    | 'review'
    | 'campaign'
    | 'confirmation'
    | 'booking'
    | 'voucher'
    | 'cabinet'
    | null
  reason: UnsubscribeReason | null
  comment: string | null
  createdAt: string
}

export const UNSUB_REASON_LABELS: Record<UnsubscribeReason, string> = {
  too_often: 'Příliš mnoho e-mailů',
  not_interested: 'E-maily ji nezajímají',
  not_coming: 'Už k nám nechodí',
  other_salon: 'Chodí do jiného salonu',
  never_signed: 'O e-maily nežádala',
  other: 'Jiný důvod',
}

export const UNSUB_ORIGIN_LABELS: Record<NonNullable<UnsubscribeLog['origin']>, string> = {
  comeback: 'Čas na další návštěvu',
  review: 'Žádost o recenzi',
  campaign: 'Kampaň',
  confirmation: 'Potvrzení rezervace',
  booking: 'Formulář rezervace',
  voucher: 'Objednávka voucheru',
  cabinet: 'Klientský kabinet',
}

export const UNSUB_VIA_LABELS: Record<NonNullable<UnsubscribeLog['via']>, string> = {
  link: 'odkaz v e-mailu',
  one_click: 'tlačítko v poště',
  form: 'zaškrtla „Nepřeji si nabídky“',
}

const CLIENT_FIELDS = 'fields[0]=name&fields[1]=email&fields[2]=phone&fields[3]=reminderOptOut'

/** Все клиентки с отпиской, по имени. */
export const fetchOptOuts = (): Promise<ClientBrief[]> =>
  fetchAllPagesStrapi<ClientBrief>(
    `/api/clients?filters[reminderOptOut][$eq]=true&${CLIENT_FIELDS}&sort=name:asc`,
  )

// Старый сервер (до s271) коллекции не знает → 404; без журнала вкладка тоже работает.
export const fetchUnsubscribeLogs = (): Promise<UnsubscribeLog[]> =>
  fetchAllPagesStrapi<UnsubscribeLog>('/api/unsubscribe-logs?sort=createdAt:desc').catch(() => [])

/** Поиск клиентки по e-mail или имени (для ручной отписки). */
export const searchClientsForOptOut = async (q: string): Promise<ClientBrief[]> => {
  const query = q.trim()
  if (query.length < 3) return []
  const enc = encodeURIComponent(query)
  return fetchAllPagesStrapi<ClientBrief>(
    `/api/clients?filters[$or][0][email][$containsi]=${enc}` +
      `&filters[$or][1][name][$containsi]=${enc}` +
      `&${CLIENT_FIELDS}&sort=name:asc`,
    50,
  )
}

// Счётчик правок флага: кэши страниц (напр. отчёт напоминаний) сверяют его и
// перечитывают данные, если отписку поменяли на другой странице.
let optOutVersion = 0
export const getOptOutVersion = (): number => optOutVersion

/** Ставит/снимает отписку. Мутация идёт через Axios — интерсептор подставляет токен. */
export const setReminderOptOut = async (clientDocId: string, optOut: boolean): Promise<void> => {
  await Axios.put(`/api/clients/${clientDocId}`, { data: { reminderOptOut: optOut } })
  optOutVersion += 1
}
