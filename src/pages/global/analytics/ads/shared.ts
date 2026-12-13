import { badgeFaintCls, badgeMutedCls, badgeNegCls, badgePosCls, badgeWarnCls } from '../../../../ui/kit'
import { kc } from '../../../../utils/money'
import type { AdLight } from '../fetch/adEconomics'

export const PLATFORM_LABEL = { google: 'Google', meta: 'Meta' } as const

/** PNO и доли: целые проценты, «—» когда делить не на что. */
export const pctText = (v: number | null): string => (v == null ? '—' : `${Math.round(v)} %`)
export const kcOrDash = (v: number | null): string => (v == null ? '—' : kc(v))
/** Результат со знаком: плюс и минус читаются без цвета. */
export const signedKc = (v: number): string => `${Math.round(v) > 0 ? '+' : ''}${kc(v)}`
export const resultCls = (v: number): string => (v < 0 ? 'text-neg' : 'text-pos')

export const LIGHT: Record<AdLight, { label: string; cls: string; hint: string }> = {
  grow: { label: 'Наращивать', cls: badgePosCls, hint: 'Реклама обходится дёшево — бюджет можно поднимать' },
  hold: { label: 'Держать', cls: badgeMutedCls, hint: 'Окупается, бюджет оставить' },
  watch: { label: 'Наблюдать', cls: badgeWarnCls, hint: 'На грани — посмотреть через неделю-две' },
  cut: { label: 'Резать', cls: badgeNegCls, hint: 'Реклама съедает больше, чем приносит' },
  few: { label: 'Мало данных', cls: badgeFaintCls, hint: 'Потрачено слишком мало, чтобы судить' },
  none: { label: 'Нет расхода', cls: badgeFaintCls, hint: 'За период расхода нет или он не загружен' },
}
