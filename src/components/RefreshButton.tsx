// Единая кнопка «обновить» всех модулей (s256, просьба владельца): квадратная кнопка с
// иконкой (крутится, пока грузится) и рядом короткое «aktualizováno 20:10» — только там, где
// известно время данных. Не сегодня — «aktualizováno 12.10 20:10». Подпись кнопки — в
// aria-label и подсказке.
import { iconBtnCls, mutedCls } from '../ui/kit'
import { fmtTimePrague, todayYmd, ymdPrague } from '../utils/date'
import { RefreshIcon } from '../pages/upsell/components/icons'

const LABEL = 'Obnovit'

/** «aktualizováno 20:10» / «aktualizováno 12.10 20:10»; без времени — пусто. */
const fmtUpdated = (ts: number | null | undefined): string => {
  if (!ts) return ''
  const iso = new Date(ts).toISOString()
  const ymd = ymdPrague(iso)
  const day = ymd === todayYmd() ? '' : `${ymd.slice(8, 10)}.${ymd.slice(5, 7)} `
  return `aktualizováno ${day}${fmtTimePrague(iso)}`
}

export function RefreshButton({
  onClick,
  loading = false,
  updatedAt = null,
  title,
  small = false,
}: {
  onClick: () => void
  loading?: boolean
  /** время данных (мс); нет — только кнопка */
  updatedAt?: number | null
  /** подсказка, если нужна точнее «Обновить» (например, «пересчитать месяц заново») */
  title?: string
  /** маленькая кнопка — в строке таблицы */
  small?: boolean
}) {
  const updated = fmtUpdated(updatedAt)
  const button = (
    <button
      type="button"
      className={small ? `${iconBtnCls} !w-[28px] !h-[28px]` : iconBtnCls}
      onClick={onClick}
      disabled={loading}
      aria-label={LABEL}
      title={title ?? LABEL}
      data-refresh
    >
      <RefreshIcon className={loading ? 'animate-spin' : undefined} />
    </button>
  )
  if (!updated) return button
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`${mutedCls} whitespace-nowrap`} data-updated>
        {updated}
      </span>
      {button}
    </span>
  )
}
