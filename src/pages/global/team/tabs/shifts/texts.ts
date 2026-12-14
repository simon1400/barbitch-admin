// Тексты редактора смен администраторов (s278). Один экран: руководство — «Tým → Směny
// administrátorek», администраторки — модуль «Rozpis směn»; отличается только подсказка.
import type { DayKey } from '../../fetch/shifts'

export interface ShiftsText {
  dayLabels: Record<DayKey, string>
  hint: string
  hintAdministrator: string
  loading: string
  loadError: string
  prev: string
  next: string
  thisWeek: string
  dirtyWeeks: (n: number) => string
  allDays: string
  confirmLeave: string
  confirmDelete: (range: string) => string
  noteUnchanged: string
  noteSaved: string
  noteDeleted: string
  badgeCurrent: string
  badgePast: string
  badgeNone: string
  badgeUnpublished: string
  badgeUnpublishedTitle: string
  badgeDuplicate: string
  badgeDirty: string
  badgeLocked: string
  placeholder: string
  other: string
  pickFromList: string
  incomplete: string
  save: string
  saving: string
  reset: string
  copyPrev: string
  copyPrevTitle: string
  copyPrevNone: string
  remove: string
}

export const SHIFTS_TEXT: ShiftsText = {
  dayLabels: { monday: 'Po', tuesday: 'Út', wednesday: 'St', thursday: 'Čt', friday: 'Pá', saturday: 'So', sunday: 'Ne' },
  hint:
    'Kdo z administrátorek má který den směnu. Rozpis hned vidí kalendář (lišta nad mřížkou), „Dnes“ i přehled dozápisů. V seznamu jsou jména z posledních týdnů; nové jméno nebo „Oprava“ přes „Jiné…“. Administrátorky vyplňují rozpis samy ve svém modulu „Rozpis směn“ (minulé týdny lze měnit jen odsud).',
  hintAdministrator:
    'Kdo z administrátorek má který den směnu. Rozpis hned vidí kalendář (lišta nad mřížkou) i vedení. Vyplňujte tento a další týdny — minulé týdny mění jen vedení. V seznamu jsou jména z posledních týdnů; nové jméno nebo „Oprava“ přes „Jiné…“.',
  loading: 'Načítání…',
  loadError: 'Rozpis se nepodařilo načíst',
  prev: 'Dřívější týdny',
  next: 'Pozdější týdny',
  thisWeek: 'Na tento týden',
  dirtyWeeks: (n) => `neuloženo týdnů: ${n}`,
  allDays: 'Všech 7 dní je povinných: „-“ — pokud nikdo nemá směnu.',
  confirmLeave: 'Rozpis má neuložené změny. Odejít bez uložení?',
  confirmDelete: (range) => `Smazat rozpis týdne ${range}? V kalendáři bude „rozpis není vyplněn“.`,
  noteUnchanged: 'Beze změny.',
  noteSaved: 'Uloženo — kalendář už tento rozpis ukazuje.',
  noteDeleted: 'Rozpis týdne smazán.',
  badgeCurrent: 'tento týden',
  badgePast: 'minulý',
  badgeNone: 'rozpis chybí',
  badgeUnpublished: 'nepublikováno',
  badgeUnpublishedTitle: 'Záznam ze Strapi bez publikace — „Uložit“ ho publikuje',
  badgeDuplicate: 'dva záznamy na týden',
  badgeDirty: 'neuloženo',
  badgeLocked: 'jen ke čtení',
  placeholder: 'Jméno nebo „Oprava“',
  other: 'Jiné…',
  pickFromList: 'Vybrat ze seznamu',
  incomplete: 'Vyplňte všech 7 dní — „-“, pokud nikdo nemá směnu.',
  save: 'Uložit',
  saving: 'Ukládám…',
  reset: 'Zrušit změny',
  copyPrev: 'Jako minulý týden',
  copyPrevTitle: 'Vyplnit dny minulého týdne (uloží se tlačítkem „Uložit“)',
  copyPrevNone: 'Minulý týden rozpis nemá',
  remove: 'Smazat rozpis',
}
