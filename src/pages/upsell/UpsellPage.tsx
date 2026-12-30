// Модуль «Дозаписи администраторов» (/upsell, owner + manager + administrator), s197; редизайн s198.
//
// Администратор видит клиентов дня — кто сейчас в салоне и кто придёт позже — и
// варианты дозаписи услуги другой категории «сразу после» или «сразу перед» их
// визитом. Клиенту −10 %, администратору 5 % от полной цены: комиссия создаётся
// черновиком «Доп. заработка», владелец подтверждает её на закрытии смены.
// Пуш мастеру и Telegram салону шлёт сервер; письма клиенту нет — он рядом.
//
// s366: вместо одной длинной страницы — вкладки (`?tab=`): Klienti dne / Moje dozápisy
// (руководству «Dozápisy a provize») / Kontrola nabídek (только руководство). Месяц у двух
// последних общий; данные за месяц грузятся при открытии вкладки, поэтому всегда свежие.
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { getSessionRole } from '../../services/auth'
import { isManagement } from '../../types/admin'
import { h1Cls, pageShellCls, tabPillCls } from '../../ui/kit'
import { todayYmd } from '../../utils/date'
import { DayTab } from './components/DayTab'
import { MineTab } from './components/MineTab'
import { ReportTab } from './components/ReportTab'

type Tab = 'day' | 'mine' | 'report'

export default function UpsellPage() {
  // руководство (владелец + управляющая, s213) видит всех администраторов и отчёт
  const isOwner = isManagement(getSessionRole())
  const [params, setParams] = useSearchParams()
  const [month, setMonth] = useState(() => todayYmd().slice(0, 7))
  const [pending, setPending] = useState(0)

  const tabs: { key: Tab; label: string }[] = [
    { key: 'day', label: 'Klienti dne' },
    { key: 'mine', label: isOwner ? 'Dozápisy a provize' : 'Moje dozápisy' },
    ...(isOwner ? [{ key: 'report' as const, label: 'Kontrola nabídek' }] : []),
  ]
  const tab: Tab = tabs.find((t) => t.key === params.get('tab'))?.key ?? 'day'

  return (
    <div className={pageShellCls}>
      <h1 className={`${h1Cls} !mb-3.5`}>Dozápisy</h1>
      <div className="flex gap-1.5 flex-wrap mb-5" role="tablist" aria-label="Sekce dozápisů">
        {tabs.map((t) => {
          const on = t.key === tab
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={on}
              className={`${tabPillCls(on)} inline-flex items-center gap-2`}
              onClick={() => setParams(t.key === 'day' ? {} : { tab: t.key }, { replace: true })}
              data-section-tab={t.key}
            >
              {t.label}
              {t.key === 'day' && pending > 0 && (
                <span
                  className="text-[11px] font-bold rounded-full px-1.5 leading-[16px] min-w-[20px] text-center bg-warn-bg text-warn"
                  title={`Neoznačený výsledek: ${pending}`}
                >
                  {pending}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* день остаётся смонтированным: недописанная отметка и выбранная дата не теряются */}
      <div hidden={tab !== 'day'}>
        <DayTab onPending={setPending} />
      </div>
      {tab === 'mine' && <MineTab month={month} onMonth={setMonth} isOwner={isOwner} />}
      {tab === 'report' && <ReportTab month={month} onMonth={setMonth} />}
    </div>
  )
}
