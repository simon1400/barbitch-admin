import { fmtCsDate } from '../../utils/date'
import { kc, kcExact, kcNum } from '../../utils/money'
import type { OwnerOverview } from './fetch/ownerOverview'

// Единый источник формулы «Результат за месяц» (без DPH) — используется и в
// blockStateItems (главная), и в помесячной разбивке «Глобальной статистики».
export const computeMonthResult = (args: {
  cashMoney: number
  cardExtraIncome: number
  cardMoney: number
  qrMoney: number
  sumMasters: number
  sumAdmins: number
  sumCombined: number
  // управляющие (s213): оклад + корректировки; нет — 0
  sumManagers?: number
  noDphCosts: number
  taxesSum: number
}): number =>
  args.cashMoney +
  args.cardExtraIncome +
  (args.cardMoney + args.qrMoney) / 1.21 -
  args.sumMasters -
  args.sumAdmins -
  args.sumCombined -
  (args.sumManagers ?? 0) -
  args.noDphCosts -
  args.taxesSum

export const blockStateItems = (
  noDphCosts: number,
  globalFlow: number,
  cashMoney: number,
  cardMoney: number,
  cardExtraIncome: number,
  sumMasters: number,
  sumAdmins: number,
  payrollSum: number,
  voucherRealized: number,
  voucherPayed: number,
  qrMoney: number,
  extraMoney: number,
  dphCosts: number,
  salonSalariesCash: number,
  salonSalariesCard: number,
  taxesSum: number,
  // Совместители (мастер+администратор) — их полная зарплата. Инвариант splitTeam:
  // sumMasters + sumAdmins + sumCombined === старый (sumMasters + sumAdmins), поэтому
  // итог «Результат за месяц» численно не меняется. combinedAdminEarnings — только
  // админ-часы совместителей (для «Результат по услугам», как и обычные админы).
  sumCombined = 0,
  combinedAdminEarnings = 0,
  // управляющие (s213) — зарплата целиком (оклад + корректировки); это расход салона,
  // поэтому вычитается и из «Результат по услугам», как зарплаты админов
  sumManagers = 0,
  // s258: число проведённых услуг — для среднего чека (оборот / услуги)
  sumClientsDone = 0,
) => {
  const items = [
    {
      title: 'Obrat',
      value: `${kcNum(globalFlow)} Kč`,
      tone: 'accent' as const,
      // s258: нал / безнал (карта + QR) по записям закрытия смен
      addValue: `hotově ${kcNum(cashMoney)} · bezhotovostně ${kcNum(cardMoney + qrMoney)}`,
    },
    {
      title: 'Výsledek za měsíc',
      value: `${kcExact(
        computeMonthResult({
          cashMoney,
          cardExtraIncome,
          cardMoney,
          qrMoney,
          sumMasters,
          sumAdmins,
          sumCombined,
          sumManagers,
          noDphCosts,
          taxesSum,
        })
      )}`,
      addValue: `${kcExact(cashMoney + cardMoney + qrMoney + cardExtraIncome - sumMasters - sumAdmins - sumCombined - sumManagers - dphCosts - taxesSum)} - s DPH`,
    },
    {
      title: 'Rozdíl',
      value: `${kcNum(cardMoney + cardExtraIncome + cashMoney + payrollSum + voucherRealized + qrMoney - globalFlow - extraMoney - voucherPayed)} Kč`,
    },
    {
      title: 'Náklady salonu',
      value: `${kcNum(noDphCosts)}`,
    },
    {
      title: 'Mzdy masterů',
      value: `${kcNum(sumMasters)}`,
    },
    {
      title: 'Mzdy administrátorek',
      value: `${kcNum(sumAdmins)}`,
    },
    ...(sumCombined !== 0
      ? [{ title: 'Mzdy — kombinovaná role', value: `${kcNum(sumCombined)}` }]
      : []),
    ...(sumManagers !== 0
      ? [{ title: 'Mzda manažerky', value: `${kcNum(sumManagers)}` }]
      : []),
    {
      title: 'Daně',
      value: `${kcNum(taxesSum)}`,
    },
    {
      title: 'Výsledek ze služeb',
      value: `${kcExact(salonSalariesCash + cardExtraIncome + salonSalariesCard - sumAdmins - combinedAdminEarnings - sumManagers - noDphCosts)}`,
    },
    {
      title: 'Průměrná útrata',
      value: `${kcNum(sumClientsDone > 0 ? globalFlow / sumClientsDone : 0)} Kč`,
      addValue: `${sumClientsDone} služeb`,
    },
  ]

  return items
}

// s258: «Коррекции» — бесплатные «Korekce do 5 dnů» (брони с флагом `korekce`), раньше
// плитка «Оправа» всегда показывала 0 (цвет Noona, которого больше нет). «Платные» — без
// них. «Не пришли» и «Отменили» — с долей от всех броней месяца, чтобы видеть тенденцию.
const pct = (part: number, whole: number): string => (whole > 0 ? `${Math.round((part / whole) * 100)} % ze všech` : '')

export const blockReservationsItems = (
  clientsAll: number,
  clientsPayed: number,
  clientsNoshow: number,
  clientsCanceled: number,
  clientsFixed: number,
  sumClientsDone: number,
  clientsPastPayed: number,
  countCreatedMonthReservation: number,
  monthReservationIndex: number,
) => [
  {
    title: 'Všechny rezervace',
    value: clientsAll,
    tone: 'accent' as const,
    addValue: 'bez interních',
  },
  {
    title: 'Realiz. / všechny placené',
    value: `${clientsPastPayed} / ${clientsPayed}`,
  },
  {
    title: 'Zbývá placených',
    value: `${clientsPayed - clientsPastPayed}`,
  },
  {
    title: 'Všechny provedené',
    value: sumClientsDone,
    addValue: 'záznamů o službách',
  },
  {
    title: 'Nepřišli',
    value: clientsNoshow,
    addValue: pct(clientsNoshow, clientsAll),
  },
  {
    title: 'Zrušili',
    value: clientsCanceled,
    addValue: pct(clientsCanceled, clientsAll),
  },
  {
    title: 'Korekce',
    value: clientsFixed,
    addValue: 'bezplatné, Korekce do 5 dnů',
  },
  {
    title: 'Rezervováno za měsíc',
    value: countCreatedMonthReservation,
    addValue: 'vytvořených rezervací',
  },
  {
    title: 'Rezervací za den',
    value: monthReservationIndex,
    addValue: 'vytvořeno za měsíc / dnů',
  },
]

const signed = (v: number): string => `${v > 0 ? '+' : ''}${kcNum(v)} Kč`

// s258: «Сейчас» — касса и последняя закрытая смена по ответу `/engine/admin/overview`.
export const blockNowItems = (o: OwnerOverview | null) => {
  const cash = o?.cash ?? null
  const shift = o?.lastShift ?? null
  return [
    {
      title: 'V pokladně',
      value: cash ? kc(cash.balance) : '—',
      tone: 'accent' as const,
      addValue: cash
        ? `podle záznamu ${fmtCsDate(cash.date)} · ${cash.closed ? 'směna uzavřena' : 'směna ještě není uzavřena'}`
        : 'záznamy pokladny zatím nejsou',
    },
    {
      title: 'Hotovost za směnu',
      value: cash ? signed(cash.income) : '—',
      addValue: cash ? `výdej ${kcNum(cash.outflow)} Kč · ${fmtCsDate(cash.date)}${cash.name ? ` · ${cash.name}` : ''}` : '',
    },
    {
      title: 'Výsledek poslední směny',
      value: shift?.result ? signed(shift.result.after - shift.result.before) : '—',
      addValue: !shift
        ? 'v deníku zatím není žádné uzavření směny'
        : shift.result
          ? `${fmtCsDate(shift.date)} · uzavřel(a) ${shift.by}`
          : `${fmtCsDate(shift.date)} · výsledek se objeví po dalším uzavření`,
    },
  ]
}
