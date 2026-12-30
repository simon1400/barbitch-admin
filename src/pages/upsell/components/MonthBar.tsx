// Шапка вкладки за месяц: название, выбор месяца, «Obnovit».
import { RefreshButton } from '../../../components/RefreshButton'
import { cardTitleCls, inputCls, mutedCls, toolbarCardCls } from '../../../ui/kit'

interface Props {
  title: string
  hint?: string
  month: string
  onMonth: (m: string) => void
  loading: boolean
  onRefresh: () => void
}

export function MonthBar({ title, hint, month, onMonth, loading, onRefresh }: Props) {
  return (
    <div className={toolbarCardCls}>
      <div className="flex items-baseline gap-x-3 gap-y-0.5 flex-wrap">
        <h2 className={cardTitleCls}>{title}</h2>
        {hint && <span className={mutedCls}>{hint}</span>}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="month"
          className={`${inputCls} w-auto !py-1.5 !text-[13px]`}
          value={month}
          onChange={(e) => e.target.value && onMonth(e.target.value)}
          aria-label="Měsíc"
        />
        <RefreshButton onClick={onRefresh} loading={loading} />
      </div>
    </div>
  )
}
