import React from 'react'
import { colHeadCls } from '../../../ui/kit'

// Ячейка таблиц админки в новом стиле (s165): заголовки — uppercase 10.5px ink-label,
// данные — 13.5px/600 ink-body. className прокидывается для выравнивания/акцентов.

export const Cell = React.memo(
  ({
    title,
    asHeader,
    className = '',
    onClick,
    hint,
    tdClassName,
    secondLine,
    secondLineClassName = '',
  }: {
    title: string
    asHeader?: boolean
    className?: string
    onClick?: () => void
    /** Всплывающая подсказка на ячейке данных */
    hint?: string
    /** Классы самой ячейки <td> (className идёт на текст) — например, видимость колонки */
    tdClassName?: string
    /** Вторая строка в той же ячейке */
    secondLine?: string
    secondLineClassName?: string
  }) =>
    asHeader ? (
      <th className={`px-3 py-[7px] text-left border-b border-line ${className}`}>
        <p
          className={
            `block ${colHeadCls} whitespace-nowrap`
          }
        >
          {title}
        </p>
      </th>
    ) : (
      <td
        className={`px-3 py-[10px] border-b border-line-soft ${onClick ? 'group cursor-pointer' : ''}${tdClassName ? ` ${tdClassName}` : ''}`}
        title={hint}
        onClick={onClick}
      >
        <span
          className={`block text-[13.5px] font-semibold text-ink-body ${className} ${onClick ? 'group-hover:text-brand' : ''}`}
        >
          {title}
        </span>
        {secondLine && (
          <span className={`block text-[13.5px] font-semibold text-ink-body ${secondLineClassName}`}>{secondLine}</span>
        )}
      </td>
    ),
)
