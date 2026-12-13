// Новые клиентки из рекламы по месяцу первой брони: сколько вернулось и сколько принесла одна.
import { cardCls, cardTitleCls, colHeadCls, hintCls } from '../../../../ui/kit'
import { monthLabelRu } from '../../../../utils/date'
import { kc } from '../../../../utils/money'
import type { AdCohort } from '../fetch/adEconomics'

const cellCls = 'py-2 pr-1 last:pr-0 md:pr-3 text-[12px] md:text-[13px] font-semibold text-ink-body'
const numCls = `${cellCls} text-right whitespace-nowrap`
const thR = `${colHeadCls} text-right pb-1 pr-1 last:pr-0 md:pr-3 max-md:!text-[9px] max-md:!tracking-normal`

export function CohortsCard({ rows }: { rows: AdCohort[] }) {
  if (!rows.length) return null
  return (
    <section className={`${cardCls} px-4 md:px-5 pt-[18px] pb-4 mb-3.5`} data-card="cohorts">
      <h2 className={`${cardTitleCls} mb-3`}>Новые клиентки из рекламы: возвращаются ли</h2>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th className={`${colHeadCls} text-left pb-1 pr-1.5 max-md:!text-[9px] max-md:!tracking-normal`}>Пришли</th>
              <th className={thR}>Всего</th>
              <th className={thR}>Верн.</th>
              {rows[0].byDays.map((d) => (
                <th key={d.days} className={thR}>
                  {d.days} дн.
                </th>
              ))}
              <th className={thR}>Сейчас</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.month} className="border-t border-line-soft" data-cohort={r.month}>
                <td className={`${cellCls} font-bold text-ink`}>{monthLabelRu(r.month).replace(/ 20(\d\d)$/, ' $1')}</td>
                <td className={numCls}>{r.clients}</td>
                <td className={numCls}>
                  {r.returned} <span className="text-ink-muted hidden md:inline">({Math.round((r.returned * 100) / r.clients)} %)</span>
                </td>
                {r.byDays.map((d) => (
                  <td key={d.days} className={numCls}>
                    {d.perClient == null ? <span className="text-ink-disabled">рано</span> : kc(d.perClient)}
                  </td>
                ))}
                <td className={`${numCls} !text-ink !font-extrabold`}>{kc(r.perClient)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={`${hintCls} mt-3`}>
        Суммы — сколько в среднем принесла одна клиентка состоявшимися визитами за 30, 60 и 90 дней от первой записи. «Рано» — срок прошёл ещё не у
        всех клиенток месяца. Коррекция возвращением не считается. От выбранного периода таблица не зависит.
      </div>
    </section>
  )
}
