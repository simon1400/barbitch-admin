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
type Preset = '30' | 'month' | 'prev' | 'all' | 'custom'
const PRESETS: [Preset, string][] = [
  ['30', '30 дней'],
  ['month', 'Этот месяц'],
  ['prev', 'Прошлый месяц'],
  ['all', 'Всё время'],
  ['custom', 'Свой период'],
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
      if (id === seq.current) setError(e instanceof Error ? e.message : 'Не удалось загрузить')
    } finally {
      if (id === seq.current) setLoading(false)
    }
  }, [range])

  useEffect(() => {
    void load()
  }, [load])

  const t = data?.totals
  const p = data?.prev?.totals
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
              <input type="date" aria-label="С" className={`${inputCls} !py-1.5 !text-[13px]`} value={range.from} min={START} max={range.to} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} data-from />
              <span className={mutedCls}>—</span>
              <input type="date" aria-label="По" className={`${inputCls} !py-1.5 !text-[13px]`} value={range.to} min={range.from} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} data-to />
            </span>
          )}
        </div>
        <RefreshButton onClick={() => void load()} loading={loading} updatedAt={loadedAt} />
      </div>

      {error && <div className={`${hintCls} text-neg mb-3`}>{error}</div>}
      {loading && !data && <div className="text-ink-soft py-8 text-center">Загрузка…</div>}

      {data && t && s && (
        <div className={loading ? 'opacity-60 transition-opacity' : ''}>
          {missing.length > 0 && (
            <div className="bg-warn-bg border border-warn-line rounded-xl px-4 py-3 mb-3.5 text-[13px] font-semibold text-warn" data-warning="missing">
              {missing.map((k) => {
                const f = data.freshness[k]
                return (
                  <div key={k}>
                    {PLATFORM_LABEL[k]}: нет расхода за {f.missing} дн. ({fmtCsDate(f.missingFrom)}
                    {f.missingTo !== f.missingFrom && ` – ${fmtCsDate(f.missingTo)}`}).
                  </div>
                )
              })}
              Пока расход неполный, реклама выглядит выгоднее, чем есть. Ввести его можно ниже, в «Откуда расход».
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 md:gap-3 mb-3.5">
            <div className={whiteTileCls} data-tile="result">
              <div className={tileLabelCls}>Окупаемость</div>
              <div className={`${tileValueBaseCls} ${resultCls(t.result)}`}>{signedKc(t.result)}</div>
              <div className={tileSubCls}>{p ? `было ${signedKc(p.result)}` : 'маржа минус реклама'}</div>
            </div>
            <div className={whiteTileCls} data-tile="pno">
              <div className={tileLabelCls}>PNO</div>
              <div className={tileValueCls}>{pctText(t.pno)}</div>
              <div className={tileSubCls}>
                {p ? `было ${pctText(p.pno)} · ` : ''}цель {s.targetFrom}–{s.targetTo} %
              </div>
            </div>
            <div className={whiteTileCls} data-tile="spend">
              <div className={tileLabelCls}>Расход</div>
              <div className={tileValueCls}>{kc(t.spend)}</div>
              <div className={tileSubCls}>{p ? `было ${kc(p.spend)}` : `Google ${kc(data.platforms.google.spend)} · Meta ${kc(data.platforms.meta.spend)}`}</div>
            </div>
            <div className={whiteTileCls} data-tile="new">
              <div className={tileLabelCls}>Новые клиентки</div>
              <div className={tileValueCls}>{num(t.newClients)}</div>
              <div className={tileSubCls}>
                {kcOrDash(t.cac)} за одну{p ? ` · было ${num(p.newClients)}` : ''}
              </div>
            </div>
          </div>

          <section className={`${cardCls} px-4 md:px-5 pt-[18px] pb-4 mb-3.5`} data-card="summary">
            <div className="flex items-baseline justify-between gap-3 flex-wrap mb-2.5">
              <h2 className={cardTitleCls}>Как получился итог</h2>
              <span className={mutedCls}>
                {fmtCsDate(data.from)} – {fmtCsDate(data.to)}
              </span>
            </div>
            <dl className="m-0 flex flex-col gap-1.5 text-[13.5px]">
              {(
                [
                  ['Выручка из рекламы', kc(t.revenue), ''],
                  ['из неё повторные визиты новых клиенток', kc(t.repeatDone + t.repeatActive), 'sub'],
                  ['из неё ещё в календаре', kc(t.revenueActive + t.repeatActive), 'sub'],
                  [`Остаётся салону${t.marginPct != null ? `, ${pctText(t.marginPct)}` : ''}`, kc(t.margin), ''],
                  ['Расход на рекламу', kc(-t.spend), ''],
                  ['Итог без гонораров', signedKc(t.result), t.result < 0 ? 'neg' : 'pos'],
                  ['Агентство и прочий маркетинг', kc(-data.fees.total), ''],
                  ['Итог с гонорарами', signedKc(t.resultWithFees), t.resultWithFees < 0 ? 'neg' : 'pos'],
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
                <summary className="cursor-pointer font-bold text-ink-muted">Что вошло в гонорары ({data.fees.items.length})</summary>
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
              Граница прибыли — PNO {pctText(t.marginPct)}: если реклама забирает больше, она в минусе.
              {t.ltv != null && ` Новая клиентка в среднем приносит ${kc(t.ltv)} выручки, вернулись ${t.returned} из ${t.newClients} (коррекции не в счёт).`}
            </div>
          </section>

          <CampaignsCard data={data} />
          <WeeksCard data={data} />
          <CohortsCard rows={data.cohorts} />

          {data.vouchers.length > 0 && (
            <section className={`${cardCls} px-4 md:px-5 pt-[18px] pb-4 mb-3.5`} data-card="vouchers">
              <h2 className={`${cardTitleCls} mb-2.5`}>Ваучеры, купленные на сайте</h2>
              {data.vouchers.map((v) => (
                <div key={v.label} className="flex justify-between gap-3 text-[13.5px] font-semibold text-ink-body py-0.5">
                  <span>{v.label}</span>
                  <span className="whitespace-nowrap">
                    {v.count} · <b className="text-ink">{kc(v.sum)}</b>
                  </span>
                </div>
              ))}
              <div className={`${hintCls} mt-2`}>В окупаемость не входят: выручка появится, когда по ваучеру придут.</div>
            </section>
          )}

          <SpendCard data={data} onChanged={load} />
          <SettingsCard settings={s} onSaved={load} />

          <div className={hintCls}>
            <b>Как считается.</b> Берутся брони, созданные за период, у которых первый заход на сайт был из рекламы Google или Meta. К ним добавлены
            все следующие визиты новых клиенток, даже если записал администратор. «Остаётся салону» — для закрытых визитов по факту: доля салона минус
            DPH с оплаты картой и материалы ({Math.round(data.averages.materials * 1000) / 10} % оборота за последние 90 дней). Для будущих визитов — по
            ставке мастера; таких {pctText(t.estimatedPct)} выручки. Аренда и зарплаты администраторов не вычитаются. Ссылка в профиле Instagram
            рекламой не считается. В гонорары входят «Затраты» категории «Маркетинг», кроме Google ADS и Meta ADS.
          </div>
        </div>
      )}
    </>
  )
}
