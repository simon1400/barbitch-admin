import { parseMoney } from '../../../utils/money'
import { strapiQuery } from '../../../lib/strapiQuery'
import { authHeaders } from '../../../lib/authHeaders'

import { Axios } from '../../../lib/api'
import { getMonthRange } from '../../../utils/getMonthRange'
import { bookingServiceTitle } from '../components/shiftClose/helpers'
import { fetchCatalogServices } from '../catalog/fetch/bookingCatalog'
import { groupProcedures, type CatalogRef, type ProcedureCategory, type ProcedureRecord } from './proceduresGroups'

interface ServiceProvidedData {
  staffSalaries: string
  salonSalaries: string
  tip: string | null
  date: string
  offer: {
    title: string
    price: number | null
  } | null
  // Записи чекаута из календаря (D2) оффера не имеют — услуга живёт в снапшоте брони
  booking: {
    services: { title?: string; serviceDocId?: string | null }[] | null
  } | null
}

const NO_SERVICE = 'Bez služby'

// 🟥 GET-ы админки идут БЕЗ токена (интерсептор Axios подставляет его только на
// мутации) → Strapi санитизирует populate по Public-роли, а у коллекции `booking`
// Public-прав нет (PII) → relation `booking` МОЛЧА выпадает из ответа. После
// cutover'а услуга живёт ТОЛЬКО в снапшоте брони (offer у записей чекаута нет) →
// все процедуры схлопывались в одну строку «Bez služby». Явный Bearer (паттерн
// shiftClose.ts, s153) возвращает booking.services в ответ.

export interface ProceduresStatsResult {
  categories: ProcedureCategory[]
  totalCount: number
  totalRevenue: number
}

export const getProceduresStats = async (month: number, year: number): Promise<ProceduresStatsResult> => {
  const { firstDay, lastDay } = getMonthRange(year, month)

  const query = strapiQuery(
    {
      filters: {
        date: {
          $gte: firstDay.toISOString(),
          $lte: lastDay.toISOString(),
        },
      },
      fields: ['staffSalaries', 'salonSalaries', 'tip', 'date'],
      populate: {
        offer: {
          fields: ['title', 'price'],
        },
        booking: {
          fields: ['services'],
        },
      },
      pagination: {
        page: 1,
        pageSize: 2000,
      },
    },
  )

  try {
    const [data, catalog] = await Promise.all([
      Axios.get(`/api/services-provided?${query}`, {
        headers: authHeaders(),
      }) as unknown as Promise<ServiceProvidedData[]>,
      // Без каталога цифры всё равно показываем — просто одной группой «Ostatní».
      fetchCatalogServices().catch((error): CatalogRef[] => {
        console.error('Error fetching service catalog:', error)
        return []
      }),
    ])

    const records: ProcedureRecord[] = []
    let totalCount = 0
    let totalRevenue = 0

    data.forEach((item) => {
      // Название процедуры: снапшот брони (новые записи из календаря) → offer
      // (~6000 исторических записей) → заглушка.
      const title =
        bookingServiceTitle(item.booking) || item.offer?.title || NO_SERVICE
      const revenue =
        parseMoney(item.staffSalaries) +
        parseMoney(item.salonSalaries) +
        parseMoney(item.tip)

      totalCount += 1
      totalRevenue += revenue

      records.push({
        title,
        serviceDocId: item.booking?.services?.[0]?.serviceDocId,
        revenue,
      })
    })

    return {
      categories: groupProcedures(records, catalog),
      totalCount,
      totalRevenue,
    }
  } catch (error) {
    console.error('Error fetching procedures stats:', error)
    return {
      categories: [],
      totalCount: 0,
      totalRevenue: 0,
    }
  }
}
