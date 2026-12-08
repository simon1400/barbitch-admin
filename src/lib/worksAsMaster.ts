/**
 * «Работает как мастер» (s249) — зеркало strapi/src/utils/works-as-master.ts.
 * Мастер ИЛИ управляющая/администратор (s325) с флагом карточки `alsoMaster`: у неё колонка в календаре,
 * запись на сайте, отпуска с блоками, план, приоритет — как у мастера. Всё
 * «управляющее»/«администраторское» (роль входа, výkaz, поручения, смены) — по-прежнему по должности.
 *
 * 🟥 Кто мастер — решать через этот хелпер, а не сравнением `position === 'master'`.
 */
/** s325: «Принимает клиенток как мастер» можно поставить управляющей и администратору. */
export const canAlsoBeMaster = (position: string | null | undefined): boolean =>
  position === 'manager' || position === 'administrator'

export const worksAsMaster = (p: { position?: string | null; alsoMaster?: boolean | null } | null | undefined): boolean =>
  p?.position === 'master' || (canAlsoBeMaster(p?.position) && p?.alsoMaster === true)
