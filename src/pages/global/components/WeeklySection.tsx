import { kcNum } from '../../../utils/money'
import { useCallback, useState } from 'react'

import { BlocksContent } from '../../dashboard/components/BlocksContent'
import { useGlobalWeekData } from '../../dashboard/hooks/useGlobalWeekData'
import { WeekSelector } from '../../dashboard/components/WeekSelector'

export const WeeklySection = () => {
  const [startDate, setStartDate] = useState<Date>()
  const [endDate, setEndDate] = useState<Date>()

  const data = useGlobalWeekData({
    startDate,
    endDate,
  })

  const handleWeekChange = useCallback((newStartDate: Date, newEndDate: Date) => {
    setStartDate(newStartDate)
    setEndDate(newEndDate)
  }, [])

  // Вычисляем средние значения за день
  const daysCount = data.daysResult.length || 7
  const avgPerDay = {
    flow: Math.round(data.globalFlow / daysCount),
    admins: Math.round(data.sumAdmins / daysCount),
    clients: Math.round(data.sumClientsDone / daysCount),
  }

  return (
    <div className={'space-y-8'}>
      {/* Week Selector */}
      <div className={'flex justify-between items-center flex-wrap gap-4'}>
        <WeekSelector onWeekChange={handleWeekChange} currentWeekRange={data.weekRange} />
      </div>

      {/* Weekly Averages */}
      <div>
        <BlocksContent
          items={[
            {
              title: 'Průměrná útrata',
              value: `${kcNum(data.averageCheck)} Kč`,
            },
            {
              title: 'Průměrný obrat/den',
              value: `${kcNum(avgPerDay.flow)} Kč`,
            },
            {
              title: 'Průměrná mzda masterů/služba',
              value: `${kcNum(data.averageMasterSalary)} Kč`,
            },
            {
              title: 'Průměrná mzda administrátorek/den',
              value: `${kcNum(avgPerDay.admins)} Kč`,
            },
            {
              title: 'Průměrně klientů/den',
              value: avgPerDay.clients,
            },
            {
              title: 'Obslouženo klientů',
              value: data.sumClientsDone,
            },
          ]}
        />
      </div>
    </div>
  )
}
