// Классы таблиц модуля «Dozápisy» (s366): отступы между колонками одинаковые у заголовка
// и ячейки — раньше их не было, и соседние колонки сливались.
import { colHeadCls } from '../../../ui/kit'

const padCls = 'px-3 first:pl-0 last:pr-0'

export const thCls = `${colHeadCls} ${padCls} pb-2 text-left whitespace-nowrap`
export const thNumCls = `${colHeadCls} ${padCls} pb-2 text-right whitespace-nowrap`
export const tdCls = `${padCls} py-2.5 align-top text-[13px] leading-[1.45] font-semibold text-ink-body`
export const tdNumCls = `${tdCls} text-right whitespace-nowrap`
export const rowCls = 'border-t border-line-soft'
