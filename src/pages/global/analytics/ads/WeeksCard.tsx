// По неделям: расход и маржа — столбцы в одной шкале (Kč), PNO — отдельным графиком под ними:
// проценты и кроны на одном поле с двумя осями читались бы как сопоставимые.
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { CHART } from '../../../../ui/chartColors'
import { cardCls, cardTitleCls, hintCls, mutedCls } from '../../../../ui/kit'
import { palette } from '../../../../ui/palette.js'
import { fmtCsDate } from '../../../../utils/date'
import { kc, num } from '../../../../utils/money'
import type { AdEconomics, AdWeek } from '../fetch/adEconomics'
import { pctText, signedKc } from './shared'

const SPEND = palette.info
const MARGIN = CHART.brand
const tick = { fontSize: 11, fontWeight: 600, fill: CHART.tick }
const label = (w: string) => `${Number(w.slice(8))}.${Number(w.slice(5, 7))}.`

const Tip = ({ active, payload }: { active?: boolean; payload?: { payload: AdWeek }[] }) => {
  if (!active || !payload?.length) return null
  const w = payload[0].payload
  return (
    <div className="bg-white border border-line rounded-[10px] px-3 py-2 shadow-pop text-[12px] font-semibold text-ink-body">
      <div className="font-extrabold text-ink mb-1">Týden od {fmtCsDate(w.week)}</div>
      <div>Výdaje: {kc(w.spend)}</div>
      <div>Marže: {kc(w.margin)}</div>
      <div>Výsledek: {signedKc(w.margin - w.spend)}</div>
      <div>PNO: {pctText(w.pno)}</div>
    </div>
  )
}

const Key = ({ color, text }: { color: string; text: string }) => (
  <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-body">
    <span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: color }} />
    {text}
  </span>
)

export function WeeksCard({ data }: { data: AdEconomics }) {
  if (data.weeks.length < 2) return null
  // неделя без выручки даёт PNO «бесконечность» — точку пропускаем, остальное не сплющиваем
  const pno = data.weeks.map((w) => ({ ...w, shown: w.pno == null ? null : Math.min(w.pno, 150) }))
  const limit = data.totals.marginPct
  return (
    <section className={`${cardCls} px-4 md:px-5 pt-[18px] pb-4 mb-3.5`} data-card="weeks">
      <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
        <h2 className={cardTitleCls}>Podle týdnů</h2>
        <span className="flex gap-4">
          <Key color={SPEND} text="Výdaje" />
          <Key color={MARGIN} text="Marže salonu" />
        </span>
      </div>
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={data.weeks} barGap={2} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="week" tickFormatter={label} tick={tick} tickLine={false} axisLine={{ stroke: CHART.grid }} minTickGap={6} />
          <YAxis tick={tick} tickLine={false} axisLine={false} tickFormatter={(v: number) => num(v)} />
          <Tooltip content={<Tip />} cursor={{ fill: CHART.grid, opacity: 0.6 }} />
          <Bar dataKey="spend" fill={SPEND} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="margin" fill={MARGIN} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>

      <div className={`${mutedCls} mt-4 mb-1`}>PNO podle týdnů, %</div>
      <ResponsiveContainer width="100%" height={130}>
        <LineChart data={pno} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="week" tickFormatter={label} tick={tick} tickLine={false} axisLine={{ stroke: CHART.grid }} minTickGap={6} />
          <YAxis tick={tick} tickLine={false} axisLine={false} domain={[0, 'auto']} />
          <Tooltip content={<Tip />} />
          {limit != null && limit > 0 && <ReferenceLine y={limit} stroke={palette['ink-muted']} strokeWidth={1.5} strokeDasharray="6 4" />}
          <Line dataKey="shown" stroke={MARGIN} strokeWidth={2} dot={{ r: 4, fill: MARGIN, stroke: '#fff', strokeWidth: 2 }} connectNulls={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
      <div className={`${hintCls} mt-2`}>
        {limit != null && limit > 0 && <>Přerušovaná čára — hranice zisku, {pctText(limit)}: nad ní je reklama ve ztrátě. </>}
        Opakované návštěvy se počítají k týdnu, kdy klientka přišla poprvé, proto poslední týdny ještě porostou. PNO nad 150 % je zobrazeno jako 150 %.
      </div>
    </section>
  )
}
