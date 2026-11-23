/* eslint-disable @typescript-eslint/no-explicit-any */
// Списания с зарплаты дня, опубликованные ДО закрытия смены (s312), и дельта смены.
//
// «Корректировки» (s215) сохраняют списание сразу опубликованным. Поэтому «до
// смены» месячные итоги его уже содержат, а дельта смены — нет: 23.11 скидки 5 %
// трём клиенткам (−163 Kč в деньгах дня) покрыты списанием администратора
// (+163), но предпросмотр видел только потерю — «Rozdíl» смены +337 вместо +500
// (ваучер), «Čistý zisk» на 163 меньше. Списание с датой смены — часть смены, как
// и черновики, которые опубликует закрытие.
//
// Поправка возвращает «до» в состояние без этих списаний: в «Разниці» payroll
// входит плюсом, в «Результат» — через зарплату сотрудника (заработок − списания),
// т. е. тоже плюсом на ту же сумму.
import { Axios } from '../../../../lib/api'
import { strapiQuery } from '../../../../lib/strapiQuery'
import { parseMoney } from '../../../../utils/money'
import { authCfg } from './drafts'
import { korekceCarryover } from './korekceCarryover'

export interface DayPayrollCarry {
  result: number
  difference: number
}

export const dayPayrollCarry = async (dateStr: string): Promise<DayPayrollCarry> => {
  const query = strapiQuery({
    filters: { date: { $eq: dateStr } },
    fields: ['sum'],
    pagination: { page: 1, pageSize: 200 },
    status: 'published',
  })
  // сбой — без поправки (как korekceCarryover): цифра показа не должна валить закрытие
  let rows: any = []
  try {
    rows = await Axios.get(`/api/payrolls?${query}`, authCfg())
  } catch (e) {
    console.error('dayPayrollCarry:', e)
  }
  const sum = (Array.isArray(rows) ? rows : []).reduce((acc: number, r: any) => acc + parseMoney(r?.sum), 0)
  return { result: -sum, difference: -sum }
}

// Обе поправки «до» для дельты смены: перенос доли коррекции (s210) + ранние
// списания дня (s312). Предпросмотр и фактическое закрытие обязаны поправлять одинаково.
export const shiftBeforeCarry = async (dateStr: string, dayItems: any[] = []): Promise<DayPayrollCarry> => {
  const [korekce, payroll] = await Promise.all([korekceCarryover(dayItems), dayPayrollCarry(dateStr)])
  return { result: korekce.result + payroll.result, difference: korekce.difference + payroll.difference }
}
