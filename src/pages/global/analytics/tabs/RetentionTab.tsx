import { useState, useEffect, useCallback } from 'react'
import { Cell } from '../../../dashboard/components/Cell'
import { StatSection } from '../../components/StatSection'
import { TableWrapper } from '../../components/TableWrapper'
import { badgeBaseCls, hintCls } from '../../../../ui/kit'
import { getRetention, type RetentionResult, type RetentionRow } from '../fetch/retention'

const pctBadge = (pct: number | null): string => {
  if (pct === null) return 'text-ink-faint bg-surface-input'
  if (pct >= 50) return 'text-pos bg-pos-bg'
  if (pct >= 30) return 'text-warn bg-warn-bg'
  return 'text-neg bg-neg-bg'
}

const PctChip = ({ w }: { w: { eligible: number; returned: number; pct: number | null } }) => (
  <span
    className={`inline-block ${badgeBaseCls} whitespace-nowrap ${pctBadge(w.pct)}`}
    title={`vrátilo se ${w.returned} z ${w.eligible}`}
  >
    {w.pct === null ? '—' : `${w.pct} % · ${w.returned}`}
  </span>
)

export default function RetentionTab() {
  const [data, setData] = useState<RetentionResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (force = false) => {
    setLoading(true)
    setError(null)
    try {
      setData(await getRetention(force))
    } catch {
      setError('Nepodařilo se načíst data')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return (
    <>
      <StatSection title="Návratnost nových klientů podle masterů" id="retention" defaultOpen>
        <div className={`w-full text-left mb-4 space-y-1 ${hintCls}`}>
          <p>
            <b>Jak číst:</b> „Nových klientů“ — kolik lidí přišlo do salonu{' '}
            <b>poprvé v životě</b> právě k tomuto masterovi. Dále — kolik % z nich se objednalo na další návštěvu (k libovolnému masterovi) během 30 / 60 / 90 dní po první. Ve štítku: procento · počet těch, kdo se vrátili.
          </p>
          <p>
            <b>Příklad:</b> Veronika má 84 nových klientů, „≤90 dní — 45 % · 38“ znamená: 38 z 84 se během tří měsíců objednalo znovu. „Ke stejnému masterovi“ — vrátili se právě k ní, ne ke kolegyni. Čím vyšší %, tím lépe si master udrží nové klienty.
          </p>
          <p className="text-ink-faint">
            Počítají se jen klienti, kterým lhůta už uplynula (první návštěva byla dostatečně dávno) — proto se čísla ve sloupcích mohou mírně lišit. Zobrazeni jsou jen aktivní masteři; „Celý salon“ — za celou historii včetně bývalých.
          </p>
        </div>
        {loading ? (
          <div className="py-12 text-center text-[13px] font-semibold text-ink-faint">
            Načítání…
          </div>
        ) : error ? (
          <div className="py-12 text-center text-[13px] font-semibold text-brand-alert">{error}</div>
        ) : !data || data.rows.length === 0 ? (
          <div className="py-12 text-center text-[13px] font-semibold text-ink-faint">
            Nedostatek dat.
          </div>
        ) : (
          <TableWrapper>
            <table className="w-full text-left">
              <thead>
                <tr>
                  <Cell title="Master" asHeader />
                  <Cell title="Nových klientů" asHeader />
                  <Cell title="Vrátili se ≤30 dní" asHeader />
                  <Cell title="≤60 dní" asHeader />
                  <Cell title="≤90 dní" asHeader />
                  <Cell title="Ke stejnému masterovi ≤90 dní" asHeader />
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r: RetentionRow) => (
                  <tr key={r.employeeId} className="hover:bg-surface-hover transition-colors">
                    <Cell title={r.name} className="font-bold text-ink" />
                    <Cell title={String(r.newClients)} />
                    <td className="px-3 py-[10px] border-b border-line-soft">
                      <PctChip w={r.r30} />
                    </td>
                    <td className="px-3 py-[10px] border-b border-line-soft">
                      <PctChip w={r.r60} />
                    </td>
                    <td className="px-3 py-[10px] border-b border-line-soft">
                      <PctChip w={r.r90} />
                    </td>
                    <td className="px-3 py-[10px] border-b border-line-soft">
                      <PctChip w={r.same90} />
                    </td>
                  </tr>
                ))}
                <tr className="bg-surface-tile">
                  <Cell title={data.total.name} className="font-extrabold text-ink" />
                  <Cell
                    title={String(data.total.newClients)}
                    className="font-extrabold text-ink"
                  />
                  <td className="px-3 py-[10px] border-b border-line-soft">
                    <PctChip w={data.total.r30} />
                  </td>
                  <td className="px-3 py-[10px] border-b border-line-soft">
                    <PctChip w={data.total.r60} />
                  </td>
                  <td className="px-3 py-[10px] border-b border-line-soft">
                    <PctChip w={data.total.r90} />
                  </td>
                  <td className="px-3 py-[10px] border-b border-line-soft">
                    <PctChip w={data.total.same90} />
                  </td>
                </tr>
              </tbody>
            </table>
          </TableWrapper>
        )}
      </StatSection>
    </>
  )
}
