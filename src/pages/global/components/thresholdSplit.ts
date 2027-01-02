// Срез výsledku по порогу из карточки сотрудника («Práh překročení») — один на таблицы
// Masters / Administrators / Combined.
//
// base («Do prahu») — часть до порога вместе с хвостом 50–99 Kč, rest («Nad práh») —
// остальное, всегда кратно 50. Делится сам výsledek, а не остаток после záloh/výplat:
// иначе «Do prahu» + «Nad práh» не сходилось бы с «Celková částka».
import { kcNum } from '../../../utils/money'

export interface ThresholdSplit {
  base: number
  rest: number
}

const STEP = 100
const MIN_TAIL = 50

export const splitByThreshold = (result: number, threshold: number | null | undefined): ThresholdSplit => {
  if (!threshold || threshold <= 0) return { base: result, rest: 0 }
  // Доли мастеров бывают с половиной кроны; хвост считаем от целых крон — тех, что видны
  // в таблице. Дробная часть остаётся в base, поэтому base + rest === result.
  const excess = Math.max(0, Math.round(result) - threshold)
  const tail = excess % STEP
  const rest = Math.max(0, tail >= MIN_TAIL ? excess - tail : excess - tail - MIN_TAIL)
  return { base: result - rest, rest }
}

/** Подсказка к «Do prahu»: «práh 11 900 + 85». Порог не превышен или не задан → нет. */
export const thresholdHint = (base: number, threshold: number | null | undefined): string | undefined => {
  if (!threshold || threshold <= 0) return undefined
  const tail = Math.round(base) - threshold
  return tail > 0 ? `práh ${kcNum(threshold)} + ${kcNum(tail)}` : undefined
}

/** Строка под таблицей; никто порог не превысил → undefined, колонок тоже нет. */
export const thresholdTotals = (splits: ThresholdSplit[]): string | undefined => {
  const base = splits.reduce((s, x) => s + x.base, 0)
  const rest = splits.reduce((s, x) => s + x.rest, 0)
  return rest > 0 ? `Do prahu celkem: ${kcNum(base)} Kč · Nad práh celkem: ${kcNum(rest)} Kč` : undefined
}
