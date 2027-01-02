// Varování v potvrzení „Smazat rezervaci úplně“ (s370): po uzavření směny server maže jen
// rezervaci — publikovaný záznam o službě a odpis za interní službu zůstávají ve mzdách.
import { kc2, parseMoney } from '../../../utils/money'
import type { CalendarBooking } from '../fetch/calendarDay'
import type { VisitCheckout } from '../fetch/engineApi'

export const DeletePublishedWarning = ({
  b,
  checkout,
}: {
  b: CalendarBooking
  /** undefined — ještě se načítá nebo se načíst nepodařilo */
  checkout: VisitCheckout | null | undefined
}) => {
  if (checkout === undefined) {
    if (b.status !== 'checkedOut') return null
    return (
      <p className="text-xs font-semibold text-red-800 dark:text-red-200" data-delete-unknown>
        ⚠️ Nepodařilo se zatím ověřit, zda je směna uzavřená. Pokud je, peníze za návštěvu zůstanou ve mzdách.
      </p>
    )
  }
  if (!checkout?.published) return null

  const tip = parseMoney(checkout.tip)
  return (
    <div
      className="space-y-1 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
      data-delete-published
    >
      <div className="text-sm font-semibold">⚠️ Směna je už uzavřená — peníze zůstanou ve mzdách</div>
      <div>
        {checkout.personalName || b.employeeNameRaw}: {kc2(parseMoney(checkout.staffSalaries))}
        {tip > 0 && ` + dýško ${kc2(tip)}`}
      </div>
      {checkout.internal && <div>Zůstane i odpis ze mzdy: {b.clientNameRaw}</div>}
      <div>Smaže se jen rezervace. Částky pak lze odstranit už jen ručně ve Strapi.</div>
    </div>
  )
}
