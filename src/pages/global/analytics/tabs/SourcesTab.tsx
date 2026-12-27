// «Источники броней» (s200): откуда пришли брони, сколько из них — новые клиенты и
// сколько эти новые клиенты принесли за всё время. Нужен, чтобы проверять отчёты
// рекламного агентства по нашим собственным броням, а не по моделям Meta/Google.
import { useCallback, useEffect, useMemo, useState } from 'react'

import { Pagination } from '../../../../components/Pagination'
import {
  badgeMutedCls,
  badgeNegCls,
  badgePosCls,
  badgeWarnCls,
  btnNeutralCls,
  cardCls,
  cardTitleCls,
  chipCls,
  colHeadCls,
  headMicroCls,
  hintCls,
  inputCls,
  mutedCls,
  pillCls,
  tileOnPageCls,
  tileLabelCls,
  tileSubCls,
  tileValueCls,
  toolbarCardCls,
} from '../../../../ui/kit'
import { addDaysYmd, fmtCsDate, todayYmd } from '../../../../utils/date'
import { kc } from '../../../../utils/money'
import {
  fetchAttributionReport,
  type AttributionBasis,
  type AttributionReport,
  type AttributionRow,
  type AttributionTouch,
} from '../fetch/attribution'

type Preset = 'month' | 'prev' | '30' | 'custom'

const STATUS_LABEL: Record<AttributionRow['status'], string> = {
  active: 'Naplánovaná',
  checkedOut: 'Uskutečněná',
  cancelled: 'Zrušená',
  noshow: 'Nepřišla',
}
const STATUS_CLS: Record<AttributionRow['status'], string> = {
  active: badgeMutedCls,
  checkedOut: badgePosCls,
  cancelled: badgeNegCls,
  noshow: badgeWarnCls,
}

const PAGE_SIZE = 25
const cellCls = 'py-2 pr-3 text-[13px] font-semibold text-ink-body align-top'
const numCls = `${cellCls} text-right whitespace-nowrap w-px`
const thL = `${colHeadCls} text-left pb-1 pr-3`
const thR = `${colHeadCls} text-right pb-1 pr-3 whitespace-nowrap`
const subTitleCls = `${headMicroCls} text-ink-muted mb-2`
const pct = (n: number, of: number): string => (of > 0 ? `${Math.round((n * 100) / of)} %` : '—')

const presetRange = (p: Exclude<Preset, 'custom'>): { from: string; to: string } => {
  const today = todayYmd()
  const monthStart = `${today.slice(0, 8)}01`
  if (p === 'month') return { from: monthStart, to: today }
  if (p === 'prev') {
    const prevEnd = addDaysYmd(monthStart, -1)
    return { from: `${prevEnd.slice(0, 8)}01`, to: prevEnd }
  }
  return { from: addDaysYmd(today, -29), to: today }
}

// Excel в чешской локали ждёт «;» и BOM, иначе кириллица и столбцы разъедутся
const csvCell = (v: unknown): string => {
  const s = v == null ? '' : String(v)
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const BOM = String.fromCharCode(0xfeff)

function downloadCsv(report: AttributionReport) {
  const head = [
    'Vytvořena', 'Datum návštěvy', 'Čas', 'Stav', 'Klient', 'ID klienta', 'Nový klient', 'Master', 'Cena, Kč',
    'Kanál', 'Kampaň', 'První vstup', 'Poslední vstup', 'Vstupní stránka', 'Kdo zapsal', 'Dozápis', 'ID rezervace',
  ]
  const lines = report.rows.map((r) =>
    [
      r.created, r.date, r.time || '', STATUS_LABEL[r.status], r.clientName, r.clientId ?? '', r.isNewClient ? 'ano' : 'ne',
      r.master, r.price, r.channelLabel, r.campaign, r.firstTouch, r.lastTouch, r.landing,
      r.createdBy || (r.origin === 'site' ? 'klient sám' : r.origin), r.rebook ? 'ano' : '', r.id,
    ].map(csvCell).join(';'),
  )
  const blob = new Blob([BOM + `${[head.join(';'), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `zdroje-rezervaci_${report.basis}_${report.from}_${report.to}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

export default function SourcesTab() {
  const [preset, setPreset] = useState<Preset>('month')
  const [range, setRange] = useState(() => presetRange('month'))
  const [basis, setBasis] = useState<AttributionBasis>('created')
  const [touch, setTouch] = useState<AttributionTouch>('first')
  const [data, setData] = useState<AttributionReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [channel, setChannel] = useState('all')
  const [onlyNew, setOnlyNew] = useState(false)
  const [page, setPage] = useState(1)

  const load = useCallback(async () => {
    if (!range.from || !range.to) return
    setLoading(true)
    setError(null)
    try {
      setData(await fetchAttributionReport({ ...range, basis, touch }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nepodařilo se načíst přehled')
    } finally {
      setLoading(false)
    }
  }, [range, basis, touch])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    setPage(1)
  }, [channel, onlyNew, data])

  const rows = useMemo(
    () => (data?.rows || []).filter((r) => (channel === 'all' || r.channel === channel) && (!onlyNew || r.isNewClient)),
    [data, channel, onlyNew],
  )
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const t = data?.totals

  const pickPreset = (p: Preset) => {
    setPreset(p)
    if (p !== 'custom') setRange(presetRange(p))
  }

  return (
    <>
      <div className={toolbarCardCls}>
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              ['month', 'Tento měsíc'],
              ['prev', 'Minulý měsíc'],
              ['30', '30 dní'],
              ['custom', 'Vlastní období'],
            ] as [Preset, string][]
          ).map(([p, label]) => (
            <button key={p} type="button" className={pillCls(preset === p)} onClick={() => pickPreset(p)} data-preset={p}>
              {label}
            </button>
          ))}
          {preset === 'custom' && (
            <span className="flex items-center gap-1.5">
              <input
                type="date"
                className={`${inputCls} !py-1.5 !text-[13px]`}
                value={range.from}
                max={range.to}
                onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
                data-from
              />
              <span className={mutedCls}>—</span>
              <input
                type="date"
                className={`${inputCls} !py-1.5 !text-[13px]`}
                value={range.to}
                min={range.from}
                onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
                data-to
              />
            </span>
          )}
        </div>
        <button type="button" className={btnNeutralCls} disabled={!data?.rows.length} onClick={() => data && downloadCsv(data)} data-csv>
          Stáhnout CSV
        </button>
      </div>

      <div className="flex items-center gap-x-5 gap-y-2 flex-wrap mb-3.5">
        <div className="flex items-center gap-1.5">
          <span className={mutedCls}>Období podle data</span>
          <button type="button" className={pillCls(basis === 'created')} onClick={() => setBasis('created')} data-basis="created">
            vytvoření rezervace
          </button>
          <button type="button" className={pillCls(basis === 'visit')} onClick={() => setBasis('visit')} data-basis="visit">
            návštěvy
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <span className={mutedCls}>Zdroj podle</span>
          <button type="button" className={pillCls(touch === 'first')} onClick={() => setTouch('first')} data-touch="first">
            prvního vstupu
          </button>
          <button type="button" className={pillCls(touch === 'last')} onClick={() => setTouch('last')} data-touch="last">
            posledního
          </button>
        </div>
      </div>

      {error && <div className={`${hintCls} text-neg mb-3`}>{error}</div>}
      {loading && !data && <div className="text-ink-soft py-8 text-center">Načítání…</div>}

      {t && data && (
        <div className={loading ? 'opacity-60 transition-opacity' : ''}>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3.5">
            <div className={tileOnPageCls} data-tile="bookings">
              <div className={tileLabelCls}>Rezervací</div>
              <div className={tileValueCls}>{t.bookings}</div>
              <div className={tileSubCls}>
                web {t.site} · administrátorka {t.admin}
              </div>
            </div>
            <div className={tileOnPageCls} data-tile="new">
              <div className={tileLabelCls}>Noví klienti</div>
              <div className={tileValueCls}>{t.newClients}</div>
              <div className={tileSubCls}>{pct(t.newClients, t.bookings)} rezervací</div>
            </div>
            <div className={tileOnPageCls} data-tile="revenue">
              <div className={tileLabelCls}>Tržby uskutečněných</div>
              <div className={tileValueCls}>{kc(t.revenue)}</div>
              <div className={tileSubCls}>podle cen rezervací</div>
            </div>
            <div className={tileOnPageCls} data-tile="coverage">
              <div className={tileLabelCls}>Zdroj zaznamenán</div>
              <div className={tileValueCls}>{pct(t.siteWithSource, t.site)}</div>
              <div className={tileSubCls}>
                {t.siteWithSource} z {t.site} rezervací z webu
              </div>
            </div>
          </div>

          <section className={`${cardCls} px-5 pt-[18px] pb-4 mb-3.5`}>
            <div className="flex items-baseline justify-between gap-3 flex-wrap mb-3">
              <h2 className={cardTitleCls}>Podle kanálů</h2>
              <span className={mutedCls}>
                {fmtCsDate(data.from)} – {fmtCsDate(data.to)} · podle data {data.basis === 'created' ? 'vytvoření' : 'návštěvy'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px]" data-table="channels">
                <thead>
                  <tr>
                    <th className={thL}>Kanál</th>
                    <th className={thR}>Rezervací</th>
                    <th className={thR}>Nových</th>
                    <th className={thR}>Uskutečněno</th>
                    <th className={thR}>Zrušeno</th>
                    <th className={thR}>Nepřišla</th>
                    <th className={thR}>Tržby rezervací</th>
                    <th className={thR} title="Všechny uskutečněné návštěvy nových klientů tohoto kanálu — za celou dobu, včetně opakovaných rezervací přes administrátorku">
                      Noví: tržby za celou dobu
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.channels.map((c) => (
                    <tr
                      key={c.key}
                      className={`border-t border-line-soft cursor-pointer hover:bg-surface-hover ${channel === c.key ? 'bg-brand-tint' : ''}`}
                      onClick={() => setChannel(channel === c.key ? 'all' : c.key)}
                      data-channel-row={c.key}
                    >
                      <td className={`${cellCls} font-bold text-ink`}>{c.label}</td>
                      <td className={numCls}>{c.bookings}</td>
                      <td className={`${numCls} text-ink font-extrabold`}>{c.newClients}</td>
                      <td className={numCls}>{c.checkedOut}</td>
                      <td className={numCls}>
                        {c.cancelled} <span className="text-ink-muted">{pct(c.cancelled, c.bookings)}</span>
                      </td>
                      <td className={numCls}>{c.noshow}</td>
                      <td className={numCls}>{kc(c.revenue)}</td>
                      <td className={numCls}>
                        {kc(c.newClientsLifetimeRevenue)}
                        {c.newClientsLifetimeVisits > 0 && <span className="text-ink-muted"> · {c.newClientsLifetimeVisits} návšt.</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={`${hintCls} mt-2`}>Klikněte na kanál — níže zůstanou jen jeho rezervace.</div>
          </section>

          {data.campaigns.length > 0 && (
            <section className={`${cardCls} px-5 pt-[18px] pb-4 mb-3.5`}>
              <h2 className={`${cardTitleCls} mb-3`}>Podle kampaní a webů</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px]" data-table="campaigns">
                  <thead>
                    <tr>
                      <th className={thL}>Kanál</th>
                      <th className={thL}>Kampaň / web</th>
                      <th className={thR}>Rezervací</th>
                      <th className={thR}>Nových</th>
                      <th className={thR}>Uskutečněno</th>
                      <th className={thR}>Zrušeno</th>
                      <th className={thR}>Tržby</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.campaigns.map((c) => (
                      <tr key={`${c.channel}|${c.campaign}`} className="border-t border-line-soft">
                        <td className={`${cellCls} text-ink-muted`}>{c.channelLabel}</td>
                        <td className={`${cellCls} font-bold text-ink break-all`}>{c.campaign}</td>
                        <td className={numCls}>{c.bookings}</td>
                        <td className={`${numCls} text-ink font-extrabold`}>{c.newClients}</td>
                        <td className={numCls}>{c.checkedOut}</td>
                        <td className={numCls}>{c.cancelled}</td>
                        <td className={numCls}>{kc(c.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className={`${cardCls} px-5 pt-[18px] pb-4 mb-3.5`}>
            <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
              <div className={`${subTitleCls} !mb-0`}>
                Rezervace{channel !== 'all' && ` · ${data.channels.find((c) => c.key === channel)?.label || ''}`}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {channel !== 'all' && (
                  <button type="button" className={pillCls(false)} onClick={() => setChannel('all')} data-reset-channel>
                    Všechny kanály
                  </button>
                )}
                <button type="button" className={chipCls(onlyNew)} onClick={() => setOnlyNew((v) => !v)} data-only-new>
                  Jen noví klienti
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px]" data-table="rows">
                <thead>
                  <tr>
                    <th className={thL}>Vytvořena</th>
                    <th className={thL}>Návštěva</th>
                    <th className={thL}>Klient</th>
                    <th className={thL}>Stav</th>
                    <th className={thL}>Kanál</th>
                    <th className={thL}>Vstupy (první → poslední)</th>
                    <th className={thR}>Cena</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((r) => (
                    <tr key={r.id} className="border-t border-line-soft">
                      <td className={`${cellCls} whitespace-nowrap`}>{fmtCsDate(r.created.slice(0, 10))} {r.created.slice(11)}</td>
                      <td className={`${cellCls} whitespace-nowrap`}>
                        <b className="text-ink">{fmtCsDate(r.date)}</b> {r.time}
                        {r.master && <div className="text-ink-muted">{r.master}</div>}
                      </td>
                      <td className={cellCls}>
                        <span className="font-bold text-ink">{r.clientName}</span>
                        {r.isNewClient && <span className={`${badgePosCls} ml-1.5`}>nová</span>}
                        {r.rebook && <span className={`${badgeMutedCls} ml-1.5`}>dozápis</span>}
                      </td>
                      <td className={cellCls}>
                        <span className={STATUS_CLS[r.status]}>{STATUS_LABEL[r.status]}</span>
                      </td>
                      <td className={cellCls}>
                        {r.channelLabel}
                        {r.createdBy && <div className="text-ink-muted">{r.createdBy}</div>}
                        {!r.createdBy && r.campaign && <div className="text-ink-muted break-all">{r.campaign}</div>}
                      </td>
                      <td className={`${cellCls} text-ink-muted break-all`}>
                        {r.hasAttribution ? (
                          <>
                            {r.firstTouch}
                            {r.lastTouch && r.lastTouch !== r.firstTouch && <> → {r.lastTouch}</>}
                            {r.landing && <div>vstup: {r.landing}</div>}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className={numCls}>{kc(r.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length === 0 && <div className={`${hintCls} pt-2`}>Žádné takové rezervace.</div>}
            <Pagination page={page} total={rows.length} pageSize={PAGE_SIZE} onPage={setPage} unit="rezervací" />
          </section>

          <div className={hintCls}>
            <b>Jak se to počítá.</b> Zdroj rezervace z webu se zaznamenává od 19.09.2026 — u starších rezervací „není zaznamenán“. „První vstup“ — úplně první návštěva webu za 90 dní, „poslední“ — poslední vstup, který nebyl přímý (přímý vstup placený zdroj nepřepíše). Nový klient — podle telefonu nebo e-mailu nemá žádnou předchozí rezervaci kromě zrušených; zrušená rezervace se jako nový klient nepočítá. „Tržby za celou dobu“ — všechny uskutečněné návštěvy nových klientů kanálu včetně opakovaných rezervací přes administrátorku; korekce („Korekce do 5 dnů“) se jako samostatná návštěva nepočítá. Dozápis z děkovací stránky přebírá zdroj původní rezervace.
          </div>
        </div>
      )}
    </>
  )
}
