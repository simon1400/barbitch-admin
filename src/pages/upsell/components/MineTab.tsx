// Вкладка «Moje dozápisy» / «Dozápisy a provize» за месяц: две суммы ОТДЕЛЬНО —
// «Ожидается» (визит впереди или смена ещё не закрыта) и «Подтверждено» (владелец
// опубликовал на закрытии смены). Владелец видит всех администраторов и разбивку по людям.
import {
  badgeFaintCls,
  badgeNegCls,
  badgeNeutralCls,
  badgePosCls,
  badgeWarnCls,
  cardCls,
  cardTitleCls,
  hintCls,
  mutedCls,
  tileAccentCls,
  tileLabelAccentCls,
  tileLabelCls,
  tileOnPageCls,
  tileValueAccentCls,
  tileValueCls,
} from '../../../ui/kit'
import { fmtCsDate } from '../../../utils/date'
import { kc } from '../../../utils/money'
import { fetchUpsellMine, type UpsellState } from '../fetch/upsellApi'
import { STATE_LABEL, upsellCountLabel } from '../labels'
import { useMonthData } from '../useMonthData'
import { MonthBar } from './MonthBar'
import { rowCls, tdCls, tdNumCls, thCls, thNumCls } from './tableCls'

const STATE_CLS: Record<UpsellState, string> = {
  awaiting_visit: badgeWarnCls,
  awaiting_confirmation: badgeNeutralCls,
  confirmed: badgePosCls,
  cancelled: badgeNegCls,
  no_commission: badgeFaintCls,
}

const tileSubCls = 'text-[12px] font-semibold text-ink-muted mt-1'
/** Ячейка строки-карточки на телефоне: без табличных отступов. */
const stackCls = 'max-md:block max-md:!p-0'
const panelCls = `${cardCls} px-5 py-[18px]`

interface Props {
  month: string
  onMonth: (m: string) => void
  isOwner: boolean
}

export function MineTab({ month, onMonth, isOwner }: Props) {
  const { data, loading, error, reload } = useMonthData(fetchUpsellMine, month, 'Nepodařilo se načíst dozápisy')

  return (
    <section data-mine>
      <MonthBar
        title={isOwner ? 'Dozápisy administrátorek za měsíc' : 'Moje dozápisy za měsíc'}
        month={month}
        onMonth={onMonth}
        loading={loading}
        onRefresh={reload}
      />
      {error && <div className={`${hintCls} text-neg mb-2`}>{error}</div>}
      <div className="grid grid-cols-2 gap-3 mb-3.5">
        <div className={tileOnPageCls} data-tile="expected">
          <div className={tileLabelCls}>Očekává se</div>
          <div className={tileValueCls}>{data ? kc(data.expectedKc) : '—'}</div>
          <div className={tileSubCls}>návštěva teprve bude, nebo směna ještě není uzavřena</div>
        </div>
        <div className={tileAccentCls} data-tile="confirmed">
          <div className={tileLabelAccentCls}>Potvrzeno</div>
          <div className={tileValueAccentCls}>{data ? kc(data.confirmedKc) : '—'}</div>
          <div className={tileSubCls}>majitel publikoval při uzavření směny</div>
        </div>
      </div>

      {/* одна администраторка = те же числа, что в плитках; разбивка нужна с двух */}
      {isOwner && data?.byAdmin && data.byAdmin.length > 1 && (
        <div className={`${panelCls} mb-3.5`}>
          <h3 className={`${cardTitleCls} mb-3`}>Podle administrátorek</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px]" data-table="by-admin">
              <thead>
                <tr>
                  <th className={thCls}>Administrátorka</th>
                  <th className={thNumCls}>Dozápisů</th>
                  <th className={thNumCls}>Očekává se</th>
                  <th className={thNumCls}>Potvrzeno</th>
                </tr>
              </thead>
              <tbody>
                {data.byAdmin.map((a) => (
                  <tr key={a.adminUsername} className={rowCls}>
                    <td className={tdCls}>
                      <b className="text-ink">{a.adminUsername}</b>
                    </td>
                    <td className={tdNumCls}>{a.count}</td>
                    <td className={tdNumCls}>{kc(a.expectedKc)}</td>
                    <td className={tdNumCls}>
                      <b className="text-brand-dark">{kc(a.confirmedKc)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {loading && !data && <div className={mutedCls}>Načítání…</div>}
      {data && data.rows.length === 0 && <div className={hintCls}>V tomto měsíci nejsou žádné dozápisy.</div>}
      {data && data.rows.length > 0 && (
        <div className={panelCls}>
          <div className="flex items-baseline gap-2 mb-3">
            <h3 className={cardTitleCls}>Seznam</h3>
            <span className="text-[12.5px] font-semibold text-ink-muted">{upsellCountLabel(data.rows.length)}</span>
          </div>
          <div className="overflow-x-auto">
            {/* на телефоне строка складывается в карточку: иначе провизия и статус уезжают за край */}
            <table className="w-full md:min-w-[720px] max-md:block" data-table="rows">
              <thead className="max-md:hidden">
                <tr>
                  <th className={thCls}>Datum</th>
                  <th className={thCls}>Klient</th>
                  <th className={thCls}>Služba · master</th>
                  {isOwner && <th className={thCls}>Administrátorka</th>}
                  <th className={thNumCls}>Cena</th>
                  <th className={thNumCls}>Provize</th>
                  <th className={thNumCls}>Stav</th>
                </tr>
              </thead>
              <tbody className="max-md:block">
                {data.rows.map((r) => (
                  <tr key={r.bookingDocId} className={`${rowCls} max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:gap-y-1 max-md:py-3`}>
                    <td className={`${tdCls} ${stackCls} max-md:order-1 whitespace-nowrap`}>
                      <b className="text-ink">{fmtCsDate(r.date)}</b>
                      <div className="text-ink-muted max-md:inline max-md:ml-1.5">{r.time}</div>
                    </td>
                    <td className={`${tdCls} ${stackCls} max-md:order-3`}>
                      <b className="text-ink">{r.clientName}</b>
                    </td>
                    <td className={`${tdCls} ${stackCls} max-md:order-5`}>
                      {r.serviceTitle}
                      <div className="text-ink-muted">{r.employeeName}</div>
                    </td>
                    {isOwner && <td className={`${tdCls} ${stackCls} max-md:order-7 max-md:col-span-2`}>{r.adminUsername}</td>}
                    <td className={`${tdNumCls} ${stackCls} max-md:order-6`}>{r.totalPrice != null ? kc(r.totalPrice) : '—'}</td>
                    <td className={`${tdNumCls} ${stackCls} max-md:order-4`}>
                      {/* у отменённой провизия не начисляется и в суммы не входит */}
                      {r.state === 'cancelled' ? (
                        <s className="text-ink-muted">{kc(r.commissionKc)}</s>
                      ) : (
                        <b className="text-pos">+{kc(r.commissionKc)}</b>
                      )}
                    </td>
                    <td className={`${tdNumCls} ${stackCls} max-md:order-2`}>
                      <span className={STATE_CLS[r.state]}>{STATE_LABEL[r.state]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
