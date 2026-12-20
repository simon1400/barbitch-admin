// «Ke schválení» — блоки, заведённые администраторами, ждут подтверждения владельца.
// До подтверждения такой блок время НЕ занимает (клиенты могут забронировать слот),
// поэтому список открывается кнопкой в тулбаре календаря со счётчиком.
//
// Повторяющиеся блоки (серия) показываются ОДНОЙ строкой: подтверждать 72 дня
// по одному бессмысленно — кнопка применяет решение ко всей серии сразу.

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { type PendingBlock, engineSetBlockApproval, fetchPendingBlocks } from '../fetch/engineApi'
import { decideRequest, type PlanRequest } from '../../schedule/fetch/schedule'
import { blokPlural, fmtHM } from './helpers'
import { ModalShell } from './ui'

interface PendingBlocksProps {
  onClose: () => void
  // после подтверждения/отклонения — перечитать календарь (занятость изменилась)
  onChanged: () => void
  // клик по карточке — открыть день блока в календаре и подсветить его
  // (у серии — самый ранний день)
  onOpen?: (b: PendingBlock) => void
}

interface PendingGroup {
  key: string
  head: PendingBlock // первый блок серии — им и оперируем (сервер сам разложит на серию)
  first: PendingBlock // самый ранний блок серии — на его день ведёт клик по карточке
  count: number
  lastDate: string
}

// «po 25. 8.» — день недели + D. M. (без года, как в остальном календаре)
const dayLabel = (d: string): string => {
  const dt = new Date(`${d}T00:00:00Z`)
  if (Number.isNaN(dt.getTime())) return d
  const dow = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'][dt.getUTCDay()]
  return `${dow} ${dt.getUTCDate()}. ${dt.getUTCMonth() + 1}.`
}

const groupBySeries = (items: PendingBlock[]): PendingGroup[] => {
  const map = new Map<string, PendingGroup>()
  for (const b of items) {
    const key = b.seriesKey || b.documentId
    const g = map.get(key)
    if (g) {
      g.count += 1
      if (b.date > g.lastDate) g.lastDate = b.date
      if (b.date < g.first.date || (b.date === g.first.date && (b.startMin ?? 0) < (g.first.startMin ?? 0))) g.first = b
    } else {
      map.set(key, { key, head: b, first: b, count: 1, lastDate: b.date })
    }
  }
  return [...map.values()]
}

export const PendingBlocksModal = ({ onClose, onChanged, onOpen }: PendingBlocksProps) => {
  const [groups, setGroups] = useState<PendingGroup[]>([])
  const [plan, setPlan] = useState<PlanRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetchPendingBlocks()
      setGroups(groupBySeries(res.items || []))
      setPlan(res.planRequests || [])
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const decide = async (g: PendingGroup, status: 'approved' | 'rejected') => {
    if (status === 'rejected') {
      const what =
        g.count > 1
          ? `celou sérii — ${g.count} ${blokPlural(g.count)} (${g.head.employeeName})`
          : `blok ${dayLabel(g.head.date)} ${fmtHM(g.head.startMin ?? 0)}–${fmtHM(g.head.endMin ?? 0)} (${g.head.employeeName})`
      if (!window.confirm(`Zamítnout ${what}?`)) return
    }
    setBusyKey(g.key)
    setError(null)
    try {
      await engineSetBlockApproval(g.head.documentId, status, g.count > 1)
      setGroups((cur) => cur.filter((x) => x.key !== g.key))
      onChanged()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyKey(null)
    }
  }

  // предложение изменения планового графика (s218)
  const decidePlan = async (r: PlanRequest, status: 'approved' | 'rejected') => {
    if (!r.personal) return
    if (status === 'rejected' && !window.confirm(`Zamítnout návrh ${r.employeeName} · ${dayLabel(r.date)} — ${r.label}?`)) return
    const key = `plan|${r.personal}|${r.date}`
    setBusyKey(key)
    setError(null)
    try {
      await decideRequest(r.personal, r.date, status)
      setPlan((cur) => cur.filter((x) => !(x.personal === r.personal && x.date === r.date)))
      onChanged()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyKey(null)
    }
  }

  const total = groups.length + plan.length

  return (
    <ModalShell title={`Ke schválení${total ? ` (${total})` : ''}`} onClose={onClose}>
      <div className="space-y-3">
        {groups.length > 0 && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Bloky zadané administrátorkami. Dokud je neschválíte, termín <b>neblokují</b> — klienti si ho můžou
            zarezervovat. Navržená změna schváleného bloku do schválení neplatí — blok zůstává, jak byl.
          </p>
        )}
        {plan.length > 0 && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Změny plánu směn navržené administrátorkami platí až po schválení.
          </p>
        )}

        {loading && <p className="text-sm text-gray-500 dark:text-gray-400">Načítám…</p>}

        {!loading && total === 0 && (
          <p className="rounded-lg bg-emerald-50 dark:bg-emerald-500/10 px-3 py-3 text-sm text-emerald-700 dark:text-emerald-300">
            Nic nečeká na schválení.
          </p>
        )}

        {groups.map((g) => (
          <div
            key={g.key}
            className="rounded-lg border border-gray-200 dark:border-[#3f3f3d] bg-white dark:bg-[#252523] px-3 py-2"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div
                className={`min-w-0 ${onOpen ? '-mx-1 -my-0.5 cursor-pointer rounded-md px-1 py-0.5 hover:bg-gray-100 dark:hover:bg-[#2e2e2c]' : ''}`}
                role={onOpen ? 'button' : undefined}
                tabIndex={onOpen ? 0 : undefined}
                title={onOpen ? (g.count > 1 ? 'Ukázat první den série v kalendáři' : 'Ukázat v kalendáři') : undefined}
                data-testid="pending-open"
                onClick={onOpen ? () => onOpen(g.first) : undefined}
                onKeyDown={
                  onOpen
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onOpen(g.first)
                        }
                      }
                    : undefined
                }
              >
                <p className="text-sm font-bold text-gray-800 dark:text-gray-200">
                  {g.head.employeeName || '—'} · {dayLabel(g.first.date)}
                  {g.count > 1 && ` – ${dayLabel(g.lastDate)}`}
                </p>
                {g.head.kind === 'change' ? (
                  <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300" data-testid="pending-change">
                    Změna: {fmtHM(g.head.startMin ?? 0)}–{fmtHM(g.head.endMin ?? 0)} → {fmtHM(g.head.proposedStartMin ?? 0)}–
                    {fmtHM(g.head.proposedEndMin ?? 0)}
                    {g.head.proposedTitle && g.head.proposedTitle !== g.head.title && ` · ${g.head.proposedTitle}`}
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      Do schválení platí blok beze změny{g.head.proposedByName ? ` · navrhl/a: ${g.head.proposedByName}` : ''}
                    </span>
                  </p>
                ) : (
                  <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">
                    {fmtHM(g.head.startMin ?? 0)}–{fmtHM(g.head.endMin ?? 0)}
                    {g.head.title && g.head.title !== 'Blokace' && ` · ${g.head.title}`}
                    {g.count > 1 && ` · ${g.count} ${blokPlural(g.count)}`}
                  </p>
                )}
                {g.head.kind !== 'change' && g.head.createdByName && (
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">zadal/a: {g.head.createdByName}</p>
                )}
                {onOpen && (
                  <p className="mt-0.5 text-xs font-semibold text-[#e71e6e]">
                    {g.count > 1 ? 'Ukázat první den v kalendáři →' : 'Ukázat v kalendáři →'}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  disabled={busyKey === g.key}
                  onClick={() => decide(g, 'approved')}
                  className="rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  Schválit{g.count > 1 ? ` (${g.count})` : ''}
                </button>
                <button
                  type="button"
                  disabled={busyKey === g.key}
                  onClick={() => decide(g, 'rejected')}
                  className="rounded-md border border-red-300 px-3 py-2 text-sm font-semibold text-red-600 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-40"
                >
                  Zamítnout
                </button>
              </div>
            </div>
          </div>
        ))}

        {plan.length > 0 && (
          <div className="space-y-2" data-testid="pending-plan">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500">Změny plánu směn</p>
            {plan.map((r) => {
              const key = `plan|${r.personal}|${r.date}`
              return (
                <div
                  key={key}
                  className="rounded-lg border border-gray-200 dark:border-[#3f3f3d] bg-white dark:bg-[#252523] px-3 py-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-gray-800 dark:text-gray-200">
                        {r.employeeName || '—'} · {dayLabel(r.date)}
                      </p>
                      <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">
                        {r.label}
                        {r.note && ` · ${r.note}`}
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                        navrhl/a: {r.by || '—'} ·{' '}
                        <Link to={`/schedule?master=${r.personal}&date=${r.date}`} className="underline">
                          plán
                        </Link>
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        disabled={busyKey === key}
                        onClick={() => decidePlan(r, 'approved')}
                        className="rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                      >
                        Schválit
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === key}
                        onClick={() => decidePlan(r, 'rejected')}
                        className="rounded-md border border-red-300 px-3 py-2 text-sm font-semibold text-red-600 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-40"
                      >
                        Zamítnout
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {error && (
          <p className="rounded-md bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-4 py-2 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-[#2e2e2c]"
          >
            Zavřít
          </button>
        </div>
      </div>
    </ModalShell>
  )
}
