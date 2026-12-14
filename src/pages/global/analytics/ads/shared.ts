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
  grow: { label: 'Navyšovat', cls: badgePosCls, hint: 'Reklama vychází levně — rozpočet lze zvýšit' },
  hold: { label: 'Držet', cls: badgeMutedCls, hint: 'Vyplácí se, rozpočet ponechat' },
  watch: { label: 'Sledovat', cls: badgeWarnCls, hint: 'Na hraně — podívat se za týden nebo dva' },
  cut: { label: 'Omezit', cls: badgeNegCls, hint: 'Reklama stojí víc, než přináší' },
  few: { label: 'Málo dat', cls: badgeFaintCls, hint: 'Utraceno příliš málo na posouzení' },
  none: { label: 'Bez výdajů', cls: badgeFaintCls, hint: 'Za období nejsou výdaje, nebo nejsou načtené' },
}
