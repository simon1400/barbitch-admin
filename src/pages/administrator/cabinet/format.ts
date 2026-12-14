import { fmtCsDate } from '../../../utils/date'

// Короткая дата «дд.мм» в таблицах кабинета. Перенесено дословно (этап 6).
/** Дата без года — таблицы всегда показывают один выбранный месяц. */
export const fmtDayMonth = (iso: string): string => fmtCsDate(iso.slice(0, 10)).slice(0, 5)
