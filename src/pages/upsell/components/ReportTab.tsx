// «Контроль предложений» — отчёт владельца за месяц (s199).
// Кто из клиентов был в салоне, кому предложили дозапись, чем закончилось, почему
// отказывались или не предлагали, и сколько клиентов осталось без отметки —
// по дням с дежурной администраторкой по графику смен.
// s366: три вида вместо одной простыни — Souhrn / Podle dnů / Klienti.
import { useState } from 'react'

import { Pagination } from '../../../components/Pagination'
import {
  badgeMutedCls,
  badgeNegCls,
  badgePosCls,
  badgeWarnCls,
  cardCls,
  chipCls,
  headMicroCls,
  hintCls,
  mutedCls,
  pillCls,
  tileOnPageCls,
  tileLabelCls,
  tileValueCls,
  tileValueNegCls,
} from '../../../ui/kit'
import { WEEKDAYS_CS, dowOfYmd, fmtCsDate } from '../../../utils/date'
import { fetchUpsellReport, type UpsellReportOutcome } from '../fetch/upsellApi'
import { OUTCOME_LABEL, reasonLabel } from '../labels'
import { useMonthData } from '../useMonthData'
import { MonthBar } from './MonthBar'
import { rowCls, tdCls, tdNumCls, thCls, thNumCls } from './tableCls'

const OUTCOME_CLS: Record<UpsellReportOutcome, string> = {
  booked: badgePosCls,
  site: badgeMutedCls,
  declined: badgeNegCls,
  not_offered: badgeWarnCls,
  missing: `${badgeWarnCls} !text-neg`,
}

const FILTERS: (UpsellReportOutcome | 'all')[] = ['all', 'missing', 'declined', 'not_offered', 'booked', 'site']
const PAGE_SIZE = 25

const tileSubCls = 'text-[12px] font-semibold text-ink-muted mt-1'
const subTitleCls = `${headMicroCls} text-ink-muted mb-2`
const panelCls = `${cardCls} px-5 py-[18px] min-w-0`
const pct = (n: number, of: number): string => (of > 0 ? `${Math.round((n * 100) / of)} %` : '—')

type View = 'summary' | 'days' | 'clients'
const VIEWS: { key: View; label: string }[] = [
  { key: 'summary', label: 'Souhrn' },
  { key: 'days', label: 'Podle dnů' },
  { key: 'clients', label: 'Klienti' },
]

interface Props {
  month: string
  onMonth: (m: string) => void
}

export function ReportTab({ month, onMonth }: Props) {
  const { data, loading, error, reload } = useMonthData(fetchUpsellReport, month, 'Nepodařilo se načíst přehled')
  const [view, setView] = useState<View>('summary')
  const [filter, setFilter] = useState<UpsellReportOutcome | 'all'>('all')
  const [page, setPage] = useState(1)
  const t = data?.totals
  const rows = (data?.rows || []).filter((r) => filter === 'all' || r.outcome === filter)
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const reasonTotal = (outcome: string) => data?.reasons.filter((r) => r.outcome === outcome).reduce((s, r) => s + r.count, 0) || 0

  const changeMonth = (m: string) => {
    setPage(1)
    onMonth(m)
  }

  return (
    <section data-report>
      <MonthBar title="Kontrola nabídek" hint="podle klientů, kteří byli v salonu" month={month} onMonth={changeMonth} loading={loading} onRefresh={reload} />
      {error && <div className={`${hintCls} text-neg mb-2`}>{error}</div>}
      {loading && !data && <div className={mutedCls}>Načítání…</div>}

      {data && data.rows.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap mb-3.5" role="tablist" aria-label="Pohled">
          {VIEWS.map((v) => (
            <button key={v.key} type="button" role="tab" aria-selected={view === v.key} className={chipCls(view === v.key)} onClick={() => setView(v.key)} data-view={v.key}>
              {v.label}
            </button>
          ))}
        </div>
      )}

      {t && (view === 'summary' || data.rows.length === 0) && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-3.5">
          <div className={tileOnPageCls} data-tile="visited">
            <div className={tileLabelCls}>Byli v salonu</div>
            <div className={tileValueCls}>{t.visited}</div>
            <div className={tileSubCls}>{t.site > 0 ? `z toho ${t.site} si přidali dozápis na webu` : 'klientů za měsíc'}</div>
          </div>
          <div className={tileOnPageCls} data-tile="coverage">
            <div className={tileLabelCls}>Označeno</div>
            <div className={tileValueCls}>{t.coveragePct != null ? `${t.coveragePct} %` : '—'}</div>
            <div className={tileSubCls}>
              {t.marked} z {t.required}
            </div>
          </div>
          <div className={tileOnPageCls} data-tile="booked">
            <div className={tileLabelCls}>Dozapsali se</div>
            <div className={`${tileValueCls} !text-pos`}>{t.booked}</div>
            <div className={tileSubCls}>{t.conversionPct != null ? `${t.conversionPct} % z nabídnutých` : 'žádné nabídky'}</div>
          </div>
          <div className={tileOnPageCls} data-tile="declined">
            <div className={tileLabelCls}>Odmítli</div>
            <div className={tileValueCls}>{t.declined}</div>
            <div className={tileSubCls}>nabídli jsme — nechtěli</div>
          </div>
          <div className={tileOnPageCls} data-tile="not-offered">
            <div className={tileLabelCls}>Nenabídnuto</div>
            <div className={tileValueCls}>{t.notOffered}</div>
            <div className={tileSubCls}>s důvodem</div>
          </div>
          <div className={tileOnPageCls} data-tile="missing">
            <div className={tileLabelCls}>Neoznačeno</div>
            <div className={t.missing > 0 ? tileValueNegCls : tileValueCls}>{t.missing}</div>
            <div className={tileSubCls}>nikdo neuzavřel</div>
          </div>
        </div>
      )}

      {data && data.rows.length === 0 && <div className={`${hintCls} pb-1`}>V tomto měsíci nejsou žádná data.</div>}

      {data && data.rows.length > 0 && view === 'summary' && (
        <div className="grid md:grid-cols-2 gap-3.5 items-start">
          <div className={panelCls}>
            <div className={subTitleCls}>Podle administrátorek</div>
            {data.byAdmin.length === 0 ? (
              <div className={hintCls}>Zatím žádná označení.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[400px]" data-table="report-admins">
                  <thead>
                    <tr>
                      <th className={thCls}>Kdo</th>
                      <th className={thNumCls}>Dozápis</th>
                      <th className={thNumCls}>Odmítnuto</th>
                      <th className={thNumCls}>Nenab.</th>
                      <th className={thNumCls}>Konverze</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byAdmin.map((a) => (
                      <tr key={a.adminUsername} className={rowCls}>
                        <td className={tdCls}>
                          <b className="text-ink">{a.adminUsername}</b>
                        </td>
                        <td className={tdNumCls}>
                          <b className="text-pos">{a.booked}</b>
                        </td>
                        <td className={tdNumCls}>{a.declined}</td>
                        <td className={tdNumCls}>{a.notOffered}</td>
                        <td className={tdNumCls}>{pct(a.booked, a.booked + a.declined)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div className={panelCls}>
            <div className={subTitleCls}>Důvody</div>
            {data.reasons.length === 0 ? (
              <div className={hintCls}>Zatím žádné důvody.</div>
            ) : (
              <div className="flex flex-col gap-1.5" data-table="report-reasons">
                {data.reasons.map((r) => {
                  const share = reasonTotal(r.outcome)
                  return (
                    <div key={`${r.outcome}|${r.reason}`} className="text-[12.5px] font-semibold text-ink-body">
                      <div className="flex items-baseline justify-between gap-2">
                        <span>
                          <span className={r.outcome === 'declined' ? 'text-neg' : 'text-warn'}>{OUTCOME_LABEL[r.outcome]}</span>
                          <span className="text-ink-disabled"> · </span>
                          <span className="text-ink">{reasonLabel(r.outcome, r.reason)}</span>
                        </span>
                        <span className="whitespace-nowrap">
                          <b className="text-ink">{r.count}</b> <span className="text-ink-muted">{pct(r.count, share)}</span>
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-surface-input overflow-hidden mt-1">
                        <div
                          className={`h-full rounded-full ${r.outcome === 'declined' ? 'bg-neg' : 'bg-warn'}`}
                          style={{ width: share > 0 ? `${(r.count * 100) / share}%` : '0%' }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {data && data.rows.length > 0 && view === 'days' && (
        <div className={panelCls}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px]" data-table="report-days">
              <thead>
                <tr>
                  <th className={thCls}>Den</th>
                  <th className={thCls}>Podle rozpisu</th>
                  <th className={thNumCls}>Byli</th>
                  <th className={thNumCls}>Dozápis</th>
                  <th className={thNumCls}>Odmítnuto</th>
                  <th className={thNumCls}>Nenab.</th>
                  <th className={thNumCls}>Neoznačeno</th>
                </tr>
              </thead>
              <tbody>
                {data.days.map((d) => (
                  <tr key={d.date} className={rowCls}>
                    <td className={`${tdCls} whitespace-nowrap`}>
                      <span className="text-ink-muted">{WEEKDAYS_CS[dowOfYmd(d.date)]}</span> <b className="text-ink">{fmtCsDate(d.date)}</b>
                    </td>
                    <td className={tdCls}>{d.duty || <span className="text-ink-muted">—</span>}</td>
                    <td className={tdNumCls}>{d.visited}</td>
                    <td className={tdNumCls}>
                      <span className="text-pos">{d.booked}</span>
                    </td>
                    <td className={tdNumCls}>{d.declined}</td>
                    <td className={tdNumCls}>{d.notOffered}</td>
                    <td className={tdNumCls}>{d.missing > 0 ? <span className={badgeNegCls}>{d.missing}</span> : 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data && data.rows.length > 0 && view === 'clients' && (
        <div className={panelCls}>
          <div className="flex items-center gap-1.5 flex-wrap mb-3">
            {FILTERS.map((f) => {
              const n = f === 'all' ? data.rows.length : data.rows.filter((r) => r.outcome === f).length
              return (
                <button
                  key={f}
                  type="button"
                  className={pillCls(filter === f)}
                  onClick={() => {
                    setFilter(f)
                    setPage(1)
                  }}
                  data-filter={f}
                >
                  {f === 'all' ? 'Všichni' : OUTCOME_LABEL[f]} {n}
                </button>
              )
            })}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]" data-table="report-rows">
              <thead>
                <tr>
                  <th className={thCls}>Datum</th>
                  <th className={thCls}>Klient</th>
                  <th className={thCls}>Návštěva</th>
                  <th className={thCls}>Výsledek</th>
                  <th className={thCls}>Kdo</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r) => (
                  <tr key={`${r.date}|${r.clientDocId}`} className={rowCls}>
                    <td className={`${tdCls} whitespace-nowrap`}>
                      <b className="text-ink">{fmtCsDate(r.date)}</b>
                      <div className="text-ink-muted">{r.time}</div>
                    </td>
                    <td className={tdCls}>
                      <b className="text-ink">{r.clientName}</b>
                    </td>
                    <td className={tdCls}>
                      {r.services.join(' + ')}
                      {r.employees.length > 0 && <div className="text-ink-muted">{r.employees.join(', ')}</div>}
                    </td>
                    <td className={tdCls}>
                      <span className={OUTCOME_CLS[r.outcome]}>{OUTCOME_LABEL[r.outcome]}</span>
                      {r.reason && <span className="text-ink"> {reasonLabel(r.outcome, r.reason)}</span>}
                      {r.comment && <div className="text-ink-muted mt-0.5">„{r.comment}“</div>}
                    </td>
                    <td className={`${tdCls} whitespace-nowrap`}>
                      {r.adminUsername || (r.outcome === 'missing' && r.duty ? <span className="text-ink-muted">směna: {r.duty}</span> : '—')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && <div className={`${hintCls} pt-2`}>Žádní takoví klienti.</div>}
          <Pagination page={page} total={rows.length} pageSize={PAGE_SIZE} onPage={setPage} unit="klientů" />
        </div>
      )}
    </section>
  )
}
