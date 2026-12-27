// «Экономика рекламы» (s338): окупается ли реклама и куда двигать бюджет. Только владелец.
// Все цифры считает сервер, формулы и оговорки — docs/marketing/MARKETING_ECONOMICS_PROMPT.md.
import { useCallback, useEffect, useRef, useState } from 'react'

import { RefreshButton } from '../../../../components/RefreshButton'
import {
  cardCls,
  cardTitleCls,
  hintCls,
  inputCls,
  mutedCls,
  pillCls,
  tileLabelCls,
  tileSubCls,
  tileValueBaseCls,
  tileValueCls,
  toolbarCardCls,
} from '../../../../ui/kit'
import { addDaysYmd, fmtCsDate, todayYmd } from '../../../../utils/date'
import { kc, num } from '../../../../utils/money'
import { CampaignsCard } from '../ads/CampaignsCard'
import { CohortsCard } from '../ads/CohortsCard'
import { SettingsCard } from '../ads/SettingsCard'
import { SpendCard } from '../ads/SpendCard'
import { WeeksCard } from '../ads/WeeksCard'
import { PLATFORM_LABEL, kcOrDash, pctText, resultCls, signedKc } from '../ads/shared'
import { fetchAdEconomics, type AdEconomics } from '../fetch/adEconomics'

const START = '2026-09-19'
// плитки стоят прямо на фоне страницы — серая tileCls с ним сливается
const whiteTileCls = `${cardCls} px-4 py-[13px]`
/** Вычитаемая сумма; ноль — без минуса («-0 Kč»). */
const minusKc = (v: number) => kc(Math.round(v) ? -v : 0)
type Preset = '30' | 'month' | 'prev' | 'all' | 'custom'
const PRESETS: [Preset, string][] = [
  ['30', '30 dní'],
  ['month', 'Tento měsíc'],
  ['prev', 'Minulý měsíc'],
  ['all', 'Za celou dobu'],
  ['custom', 'Vlastní období'],
]

const presetRange = (p: Exclude<Preset, 'custom'>): { from: string; to: string } => {
  const today = todayYmd()
  const monthStart = `${today.slice(0, 8)}01`
  if (p === 'month') return { from: monthStart, to: today }
  if (p === 'prev') {
    const end = addDaysYmd(monthStart, -1)
    return { from: `${end.slice(0, 8)}01`, to: end }
  }
  if (p === 'all') {
    // сервер отдаёт не больше 400 дней
    const floor = addDaysYmd(today, -400)
    return { from: floor > START ? floor : START, to: today }
  }
  return { from: addDaysYmd(today, -29), to: today }
}

/** s351: один столбец «Vouchery koupené na webu» — по первому или по последнему заходу. */
function VoucherSources({ title, rows }: { title: string; rows: AdEconomics['vouchers'] }) {
  return (
    <div>
      <div className={`${hintCls} font-bold mb-1`}>{title}</div>
      {rows.map((v) => (
        <div key={v.label} className="flex justify-between gap-3 text-[13.5px] font-semibold text-ink-body py-0.5">
          <span>{v.label}</span>
          <span className="whitespace-nowrap">
            {v.count} · <b className="text-ink">{kc(v.sum)}</b>
          </span>
        </div>
      ))}
    </div>
  )
}

export default function AdEconomicsTab() {
  const [preset, setPreset] = useState<Preset>('30')
  const [range, setRange] = useState(() => presetRange('30'))
  const [data, setData] = useState<AdEconomics | null>(null)
  const [loadedAt, setLoadedAt] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // быстрые клики по периодам: ответ на старый запрос не должен перебить новый
  const seq = useRef(0)

  const load = useCallback(async () => {
    if (!range.from || !range.to) return
    const id = ++seq.current
    setLoading(true)
    setError(null)
    try {
      const res = await fetchAdEconomics(range.from, range.to)
      if (id !== seq.current) return
      setData(res)
      setLoadedAt(Date.now())
    } catch (e) {
      if (id === seq.current) setError(e instanceof Error ? e.message : 'Nepodařilo se načíst')
    } finally {
      if (id === seq.current) setLoading(false)
    }
  }, [range])

  useEffect(() => {
    void load()
  }, [load])

  const t = data?.totals
  const p = data?.prev?.totals
  // s362: «zůstává 45 %» — это доля салона (≈60 %) уже без DPH и материалов; показываем все шаги
  const split = t && t.dph !== undefined && t.materials !== undefined && t.revenue > 0
    ? { salon: t.margin + t.dph + t.materials, dph: t.dph, materials: t.materials }
    : null
  const share = (v: number) => pctText(t && t.revenue > 0 ? (v / t.revenue) * 100 : null)
  const s = data?.settings
  const missing = data ? (['google', 'meta'] as const).filter((k) => data.freshness[k].missing > 0) : []

  return (
    <>
      <div className={toolbarCardCls}>
        <div className="flex items-center gap-1.5 flex-wrap">
          {PRESETS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={pillCls(preset === key)}
              onClick={() => {
                setPreset(key)
                if (key !== 'custom') setRange(presetRange(key))
              }}
              data-preset={key}
            >
              {label}
            </button>
          ))}
          {preset === 'custom' && (
            <span className="flex items-center gap-1.5">
              <input type="date" aria-label="Od" className={`${inputCls} !py-1.5 !text-[13px]`} value={range.from} min={START} max={range.to} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} data-from />
              <span className={mutedCls}>—</span>
              <input type="date" aria-label="Do" className={`${inputCls} !py-1.5 !text-[13px]`} value={range.to} min={range.from} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} data-to />
            </span>
          )}
        </div>
        <RefreshButton onClick={() => void load()} loading={loading} updatedAt={loadedAt} />
      </div>

      {error && <div className={`${hintCls} text-neg mb-3`}>{error}</div>}
      {loading && !data && <div className="text-ink-soft py-8 text-center">Načítání…</div>}

      {data && t && s && (
        <div className={loading ? 'opacity-60 transition-opacity' : ''}>
          {missing.length > 0 && (
            <div className="bg-warn-bg border border-warn-line rounded-xl px-4 py-3 mb-3.5 text-[13px] font-semibold text-warn" data-warning="missing">
              {missing.map((k) => {
                const f = data.freshness[k]
                return (
                  <div key={k}>
                    {PLATFORM_LABEL[k]}: chybí výdaje za {f.missing} dní ({fmtCsDate(f.missingFrom)}
                    {f.missingTo !== f.missingFrom && ` – ${fmtCsDate(f.missingTo)}`}).
                  </div>
                )
              })}
              Dokud nejsou výdaje úplné, vypadá reklama výhodněji, než je. Doplnit je můžete níže v části „Odkud jsou výdaje“.
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 md:gap-3 mb-3.5">
            <div className={whiteTileCls} data-tile="result">
              <div className={tileLabelCls}>Návratnost</div>
              <div className={`${tileValueBaseCls} ${resultCls(t.result)}`}>{signedKc(t.result)}</div>
              <div className={tileSubCls}>{p ? `bylo ${signedKc(p.result)}` : 'marže minus reklama'}</div>
            </div>
            <div className={whiteTileCls} data-tile="pno">
              <div className={tileLabelCls}>PNO</div>
              <div className={tileValueCls}>{pctText(t.pno)}</div>
              <div className={tileSubCls}>
                {p ? `bylo ${pctText(p.pno)} · ` : ''}cíl {s.targetFrom}–{s.targetTo} %
              </div>
            </div>
            <div className={whiteTileCls} data-tile="spend">
              <div className={tileLabelCls}>Výdaje</div>
              <div className={tileValueCls}>{kc(t.spend)}</div>
              <div className={tileSubCls}>{p ? `bylo ${kc(p.spend)}` : `Google ${kc(data.platforms.google.spend)} · Meta ${kc(data.platforms.meta.spend)}`}</div>
            </div>
            <div className={whiteTileCls} data-tile="new">
              <div className={tileLabelCls}>Nové klientky</div>
              <div className={tileValueCls}>{num(t.newClients)}</div>
              <div className={tileSubCls}>
                {kcOrDash(t.cac)} za jednu{p ? ` · bylo ${num(p.newClients)}` : ''}
              </div>
            </div>
          </div>

          <section className={`${cardCls} px-4 md:px-5 pt-[18px] pb-4 mb-3.5`} data-card="summary">
            <div className="flex items-baseline justify-between gap-3 flex-wrap mb-2.5">
              <h2 className={cardTitleCls}>Jak vznikl výsledek</h2>
              <span className={mutedCls}>
                {fmtCsDate(data.from)} – {fmtCsDate(data.to)}
              </span>
            </div>
            <dl className="m-0 flex flex-col gap-1.5 text-[13.5px]">
              {(
                [
                  ['Tržby z reklamy', kc(t.revenue), ''],
                  ['z toho opakované návštěvy nových klientek', kc(t.repeatDone + t.repeatActive), 'sub'],
                  ['z toho ještě v kalendáři', kc(t.revenueActive + t.repeatActive), 'sub'],
                  ...(split
                    ? [
                        [`Podíl salonu po odečtení podílu masterů, ${share(split.salon)}`, kc(split.salon), ''],
                        [`DPH z plateb kartou, ${share(split.dph)}`, minusKc(split.dph), 'sub'],
                        [`Materiál, ${share(split.materials)}`, minusKc(split.materials), 'sub'],
                      ]
                    : []),
                  [`Zůstává salonu${split ? ' po DPH a materiálu' : ''}${t.marginPct != null ? `, ${pctText(t.marginPct)}` : ''}`, kc(t.margin), ''],
                  ['Výdaje na reklamu', minusKc(t.spend), ''],
                  ['Výsledek bez honorářů', signedKc(t.result), t.result < 0 ? 'neg' : 'pos'],
                  ['Agentura a ostatní marketing', minusKc(data.fees.total), ''],
                  ['Výsledek s honoráři', signedKc(t.resultWithFees), t.resultWithFees < 0 ? 'neg' : 'pos'],
                ] as [string, string, '' | 'sub' | 'neg' | 'pos'][]
              ).map(([label, value, kind]) => (
                <div key={label} className={`flex justify-between gap-3 ${kind === 'sub' ? 'pl-3 text-[12.5px]' : ''} ${kind === 'neg' || kind === 'pos' ? 'border-t border-line-soft pt-1.5' : ''}`}>
                  <dt className={kind === 'sub' ? 'text-ink-muted font-medium' : 'text-ink-body font-semibold'}>{label}</dt>
                  <dd className={`m-0 whitespace-nowrap font-extrabold ${kind === 'neg' ? 'text-neg' : kind === 'pos' ? 'text-pos' : kind === 'sub' ? '!font-semibold text-ink-muted' : 'text-ink'}`}>{value}</dd>
                </div>
              ))}
            </dl>
            {data.fees.items.length > 0 && (
              <details className="mt-3 text-[12.5px] text-ink-body" data-fees>
                <summary className="cursor-pointer font-bold text-ink-muted">Co je zahrnuto v honorářích ({data.fees.items.length})</summary>
                <ul className="m-0 mt-1.5 pl-4 list-disc">
                  {data.fees.items.map((f, i) => (
                    <li key={i}>
                      {fmtCsDate(f.date)} · {f.name} · {kc(f.sum)}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div className={`${hintCls} mt-3`}>
              Hranice zisku — PNO {pctText(t.marginPct)}: pokud reklama spotřebuje víc, je ve ztrátě.
              {t.ltv != null && ` Nová klientka průměrně přinese tržby ${kc(t.ltv)}, vrátilo se ${t.returned} z ${t.newClients} (korekce se nepočítají).`}
            </div>
          </section>

          <CampaignsCard data={data} />
          <WeeksCard data={data} />
          <CohortsCard rows={data.cohorts} />

          {data.vouchers.length > 0 && (
            <section className={`${cardCls} px-4 md:px-5 pt-[18px] pb-4 mb-3.5`} data-card="vouchers">
              <h2 className={`${cardTitleCls} mb-2.5`}>Vouchery koupené na webu</h2>
              <div className={`grid gap-x-8 gap-y-3 ${data.vouchersLast ? 'md:grid-cols-2' : ''}`}>
                <VoucherSources title="Podle prvního vstupu" rows={data.vouchers} />
                {data.vouchersLast && <VoucherSources title="Podle posledního vstupu" rows={data.vouchersLast} />}
              </div>
              <div className={`${hintCls} mt-2`}>
                Do návratnosti se nepočítají: tržby vzniknou, až bude voucher uplatněn. Návrat z platební brány se za vstup
                nepovažuje (dřívější nákupy s ním jsou vedeny jako přímý vstup).
              </div>
            </section>
          )}

          <SpendCard data={data} onChanged={load} />
          <SettingsCard settings={s} onSaved={load} />

          <div className={hintCls}>
            <b>Jak se to počítá.</b> Berou se rezervace vytvořené v daném období, u nichž první vstup na web byl z reklamy Google nebo Meta. K nim se přičítají všechny další návštěvy nových klientek, i když je zapsala administrátorka. „Zůstává salonu“ — u uzavřených návštěv podle skutečnosti: podíl salonu minus DPH z plateb kartou a materiál ({Math.round(data.averages.materials * 1000) / 10} % obratu za posledních 90 dní). U budoucích návštěv podle sazby mastera; ty tvoří {pctText(t.estimatedPct)} tržeb. Nájem a mzdy administrátorek se neodečítají. Odkaz v profilu Instagramu se za reklamu nepovažuje. Do honorářů patří „Náklady“ z kategorie „Marketing“ kromě Google ADS a Meta ADS.
          </div>
        </div>
      )}
    </>
  )
}
