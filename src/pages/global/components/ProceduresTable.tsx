import { kcNum, num } from '../../../utils/money'
import { Fragment, useState, useMemo } from 'react'

import type { ProcedureCategory, ProcedureStats } from '../fetch/proceduresGroups'

import { Cell } from '../../dashboard/components/Cell'
import { TableWrapper } from './TableWrapper'
import { colHeadCls } from '../../../ui/kit'

type SortField = 'name' | 'count' | 'totalRevenue'
type SortDirection = 'asc' | 'desc'

interface ProceduresTableProps {
  data: ProcedureCategory[]
  totalCount: number
  totalRevenue: number
  loading: boolean
}

const average = (row: ProcedureStats) =>
  row.count > 0 ? Math.round(row.totalRevenue / row.count) : 0

const categoryNumCls =
  'px-3 py-[10px] border-b border-line whitespace-nowrap text-[14px] font-extrabold text-ink'

const NumberCells = ({ row }: { row: ProcedureStats }) => (
  <>
    <Cell className="whitespace-nowrap" title={num(row.count)} />
    <Cell className="whitespace-nowrap" title={`${kcNum(row.totalRevenue)} Kč`} />
    <Cell className="whitespace-nowrap" title={`${kcNum(average(row))} Kč`} />
  </>
)

const Chevron = ({ open }: { open: boolean }) => (
  <span
    aria-hidden
    className={`w-[15px] shrink-0 text-center text-[17px] leading-none font-bold text-ink-faint transition-transform ${open ? 'rotate-90' : ''}`}
  >
    ›
  </span>
)

export const ProceduresTable = ({ data, totalCount, totalRevenue, loading }: ProceduresTableProps) => {
  const [sortField, setSortField] = useState<SortField>('count')
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc')

  // Категории раскрыты, варианты услуг — свёрнуты; храним отклонения от этого.
  const [closedCategories, setClosedCategories] = useState<Set<string>>(new Set())
  const [openServices, setOpenServices] = useState<Set<string>>(new Set())

  const toggle = (set: typeof setOpenServices, key: string) =>
    set((prev) => {
      const next = new Set(prev)
      if (!next.delete(key)) next.add(key)
      return next
    })

  // Порядок категорий — как в каталоге; сортируются услуги внутри и их варианты.
  const sortedData = useMemo(() => {
    const compare = (a: ProcedureStats, b: ProcedureStats) => {
      const aValue = a[sortField]
      const bValue = b[sortField]

      if (typeof aValue === 'string' && typeof bValue === 'string') {
        return sortDirection === 'asc'
          ? aValue.localeCompare(bValue, 'cs')
          : bValue.localeCompare(aValue, 'cs')
      }

      if (typeof aValue === 'number' && typeof bValue === 'number') {
        return sortDirection === 'asc' ? aValue - bValue : bValue - aValue
      }

      return 0
    }
    return data.map((category) => ({
      ...category,
      services: [...category.services]
        .sort(compare)
        .map((service) => ({ ...service, variants: [...service.variants].sort(compare) })),
    }))
  }, [data, sortField, sortDirection])

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDirection('desc')
    }
  }

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) return '↕'
    return sortDirection === 'asc' ? '↑' : '↓'
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand"></div>
      </div>
    )
  }

  if (data.length === 0) {
    return (
      <div className="py-12 text-center text-[13px] font-semibold text-ink-faint">
        Za vybrané období nejsou žádná data
      </div>
    )
  }

  return (
    <TableWrapper
      totalSum={`${kcNum(totalRevenue)} Kč`}
      totalLabel={`Procedur celkem: ${num(totalCount)}`}
    >
      {/* Названия комбо-услуг из снапшота брони («Gel lak manikúra + Francouzská
          manikúra + Posílení nehtů + …») длиннее экрана → min-w-max растягивал
          таблицу и включал горизонтальный скролл на десктопе. Теперь колонка
          названия переносится по словам, числовые колонки ужимаются по контенту
          (w-px + nowrap), а min-w нужен только чтобы таблица не схлопывалась на
          узком телефоне. */}
      <table className="w-full text-left min-w-[560px]">
        <thead>
          <tr>
            <th
              className="px-3 py-[7px] text-left border-b border-line cursor-pointer select-none"
              onClick={() => handleSort('name')}
            >
              <p className={`flex items-center gap-2 ${colHeadCls} whitespace-nowrap`}>
                Název procedury
                <span className="text-[10px]">{getSortIcon('name')}</span>
              </p>
            </th>
            <th
              className="w-px whitespace-nowrap px-3 py-[7px] text-left border-b border-line cursor-pointer select-none"
              onClick={() => handleSort('count')}
            >
              <p className={`flex items-center gap-2 ${colHeadCls} whitespace-nowrap`}>
                Počet
                <span className="text-[10px]">{getSortIcon('count')}</span>
              </p>
            </th>
            <th
              className="w-px whitespace-nowrap px-3 py-[7px] text-left border-b border-line cursor-pointer select-none"
              onClick={() => handleSort('totalRevenue')}
            >
              <p className={`flex items-center gap-2 ${colHeadCls} whitespace-nowrap`}>
                Celkové tržby
                <span className="text-[10px]">{getSortIcon('totalRevenue')}</span>
              </p>
            </th>
            <th className="w-px whitespace-nowrap px-3 py-[7px] text-left border-b border-line">
              <p className={`${colHeadCls} whitespace-nowrap`}>
                Prům. útrata
              </p>
            </th>
          </tr>
        </thead>
        <tbody>
          {sortedData.map((category) => {
            const categoryOpen = !closedCategories.has(category.key)
            const share = totalRevenue > 0 ? Math.round((category.totalRevenue / totalRevenue) * 100) : 0

            return (
              <Fragment key={category.key}>
                <tr className="bg-surface-tile" data-category={category.name}>
                  <td className="px-3 py-[10px] border-b border-line">
                    <button
                      type="button"
                      aria-expanded={categoryOpen}
                      onClick={() => toggle(setClosedCategories, category.key)}
                      className="flex w-full items-center gap-1.5 border-0 bg-transparent p-0 pl-2 text-left text-[14px] font-extrabold text-ink"
                    >
                      <Chevron open={categoryOpen} />
                      {category.name}
                    </button>
                  </td>
                  <td className={categoryNumCls}>{num(category.count)}</td>
                  <td className={categoryNumCls}>
                    {`${kcNum(category.totalRevenue)} Kč`}
                    <span className="ml-1.5 text-[12px] font-semibold text-ink-faint">{`${share} %`}</span>
                  </td>
                  <td className={categoryNumCls}>{`${kcNum(average(category))} Kč`}</td>
                </tr>

                {categoryOpen &&
                  category.services.map((service) => {
                    const serviceKey = `${category.key}|${service.key}`
                    const [first] = service.variants
                    // Единственный вариант с тем же названием раскрывать незачем.
                    const expandable = service.variants.length > 1 || first.name !== service.name
                    const serviceOpen = expandable && openServices.has(serviceKey)

                    return (
                      <Fragment key={serviceKey}>
                        <tr className="hover:bg-surface-hover transition-colors" data-service={service.name}>
                          <td className="px-3 py-[10px] border-b border-line-soft">
                            {expandable ? (
                              <button
                                type="button"
                                aria-expanded={serviceOpen}
                                onClick={() => toggle(setOpenServices, serviceKey)}
                                className="flex w-full items-center gap-1.5 border-0 bg-transparent p-0 pl-6 text-left text-[13.5px] font-semibold text-ink-body hover:text-brand"
                              >
                                <Chevron open={serviceOpen} />
                                {service.name}
                              </button>
                            ) : (
                              <span className="block pl-[45px] text-[13.5px] font-semibold text-ink-body">
                                {service.name}
                              </span>
                            )}
                          </td>
                          <NumberCells row={service} />
                        </tr>

                        {serviceOpen &&
                          service.variants.map((variant) => (
                            <tr key={variant.name} className="hover:bg-surface-hover transition-colors" data-variant>
                              <td className="px-3 py-[8px] border-b border-line-soft">
                                <span className="block break-words pl-[62px] text-[13px] font-medium text-ink-soft">
                                  {variant.name === service.name ? `${variant.name} – bez doplňků` : variant.name}
                                </span>
                              </td>
                              <NumberCells row={variant} />
                            </tr>
                          ))}
                      </Fragment>
                    )
                  })}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </TableWrapper>
  )
}
