// Дни рождения сотрудников (s221): у кого из активных сотрудников день рождения в
// ближайшие 30 дней; если ни у кого — самый ближайший. Карточка на «Сегодня» (руководство) и в кабинете администратора.
//
// 🟥 Данные — ТОЛЬКО ручка движка. Дата рождения лежит в компоненте
// `personal.oficial` рядом с номером документа и адресами; сессии сотрудника сервер
// этот компонент не отдаёт вовсе (403 на запрос, вырезается из ответа). Сюда
// приходят день и месяц — года рождения и возраста в ответе нет.
import { daysText } from '../utils/date'
import { makeApiFetch } from './apiFetch'

export interface Birthday {
  /** documentId карточки; у постоянных дат (s237) — 'owner' / 'salon' */
  docId: string
  name: string
  /** 'master' | 'administrator' | 'manager'; постоянные даты — 'owner' | 'salon' */
  position: string | null
  day: number
  month: number
  /** дата ближайшего дня рождения, YYYY-MM-DD */
  next: string
  /** 0 — сегодня */
  daysLeft: number
  /** только у салона: сколько лет исполняется */
  years?: number
}

export interface Birthdays {
  today: string
  horizonDays: number
  items: Birthday[]
  /** в горизонт не попал никто — в items самый ближайший день рождения */
  nearestOnly?: boolean
  /** сотрудники, у которых дата в карточке не распознана; приходит только руководству */
  unknown: string[]
}

const CODE_MESSAGES: Record<string, string> = {
  unauthorized: 'Přihlášení vypršelo — přihlaste se znovu.',
}

const birthdaysFetch = makeApiFetch('/api', CODE_MESSAGES, (status) => `Chyba ${status}`)

export const fetchBirthdays = () => birthdaysFetch<Birthdays>('GET', '/engine/admin/birthdays')

const POSITION_LABEL: Record<string, string> = {
  master: 'master',
  administrator: 'administrátorka',
  manager: 'manažerka',
  owner: 'majitel',
}

const yearsCs = (n: number): string => {
  if (n === 1) return `${n} rok`
  if (n >= 2 && n <= 4) return `${n} roky`
  return `${n} let`
}

/** Подпись под именем: должность; у салона — «salon slaví N let». */
export const birthdayLabel = (b: Pick<Birthday, 'position' | 'years'>): string =>
  b.position === 'salon' ? (b.years ? `salon slaví ${yearsCs(b.years)}` : 'narozeniny salonu') : (b.position && POSITION_LABEL[b.position]) || ''

/** «dnes» / «zítra» / «za N dní» */
export const daysLeftLabel = (daysLeft: number): string =>
  daysLeft === 0 ? 'dnes' : daysLeft === 1 ? 'zítra' : `za ${daysText(daysLeft)}`
