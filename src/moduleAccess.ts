// ЕДИНЫЙ реестр модулей админки и ролей, которым они доступны.
// Открыть/закрыть модуль для роли = поменять массив roles ЗДЕСЬ — больше нигде.
// Реестр питает: роуты (ModuleRoute в App.tsx), меню в шапке (AdminHeader — пилюли
// главного меню + дропдаун «Ещё») и внутристраничный гейт (OwnerProtection).
// «Главная» в меню не отсюда — она своя у каждой роли
// (owner/manager → /global, administrator → /administrator-cabinet, master → /).
// manager (управляющая, s213) = владелец везде, КРОМЕ email-рассылки.

import type { UserRole } from './types/admin'

export interface ModuleDef {
  path: string
  label: string
  // кто видит модуль (пункт меню + доступ по роуту)
  roles: UserRole[]
  // модуль с вложенными URL-табами (подсветка пункта и матч гейта по startsWith)
  hasTabs?: boolean
  // второстепенный модуль — в шапке уходит в дропдаун «Ещё» (если у роли модулей много);
  // список ролей = в «Ещё» только у них, у остальных на виду (s325). modulesForRole отдаёт boolean
  more?: boolean | UserRole[]
  // вкладки модуля с hasTabs, закрытые части его ролей: сегмент URL → кто видит
  // (пункт саб-меню + внутристраничный гейт); вкладки вне списка — все roles модуля
  tabRoles?: Record<string, UserRole[]>
}

const MODULES: ModuleDef[] = [
  // дашборд «что требует внимания» (s214) — первая пилюля руководства; домашняя остаётся /global
  { path: '/today', label: 'Dnes', roles: ['owner', 'manager'] },
  // ежедневный отчёт управляющей владельцу (s239) — на виду, не в «Ещё»; администраторам — нет
  { path: '/vykaz', label: 'Výkaz práce', roles: ['manager'] },
  // «Směna» (s263): касса и часы дня вместо панели Strapi + задачи администраторам (s262, вкладка
  // «Úkoly»; `/ukoly` — редирект сюда). Руководство видит кассу и часы администраторек дня, свои
  // задачи — в «Команде → Úkoly» и «/vykaz → Úkoly»
  { path: '/smena', label: 'Směna', roles: ['owner', 'manager', 'administrator'] },
  // календарь: master попадает только по кнопке (read-only своя неделя), меню у него нет
  { path: '/calendar', label: 'Kalendář', roles: ['owner', 'manager', 'administrator', 'master'] },
  // «Экономика рекламы» (s338) — только владелец
  { path: '/global/analytics', label: 'Analytika', roles: ['owner', 'manager'], hasTabs: true, tabRoles: { ads: ['owner'] } },
  // «Výkazy» (s239) — отчёты управляющей читает только владелец; «Úkoly» (s240) — поручения
  // ей ставит только владелец (свои она видит в /vykaz)
  {
    path: '/global/team',
    label: 'Tým',
    roles: ['owner', 'manager'],
    hasTabs: true,
    tabRoles: { reports: ['owner'], tasks: ['owner'] },
  },
  // плановый график мастеров (s218): администратор видит и ПРЕДЛАГАЕТ изменения дня
  // (действуют после согласования руководства); мастер сам себе ничего не меняет
  // s325 (владелец): у руководства — в «Ещё», у администратора на виду
  { path: '/schedule', label: 'Plán směn', roles: ['owner', 'manager', 'administrator'], more: ['owner', 'manager'] },
  // недельный график смен администраторов (s278): администраторки заполняют сами (прошлые недели
  // только чтение, удаления нет — гейт на сервере); руководство правит его в «Команда → Смены»
  { path: '/rozpis', label: 'Rozpis směn', roles: ['administrator'] },
  { path: '/upsell', label: 'Dozápisy', roles: ['owner', 'manager', 'administrator'], more: ['owner', 'manager'] },
  // склад расходников (s251): считать/приход/«došlo» — все три роли; позиции и цены —
  // руководство (гейт вкладки «Nastavení» и цен — на сервере). hasTabs — подсветка пункта на
  // /stock/i/… и /stock/l/… (экраны QR-ярлыков).
  { path: '/stock', label: 'Sklad', roles: ['owner', 'manager', 'administrator'], hasTabs: true },
  { path: '/global/catalog', label: 'Katalog služeb', roles: ['owner', 'manager', 'administrator'] },
  { path: '/global/shift-close', label: 'Uzavření směny', roles: ['owner', 'manager'] },
  // s328: administrátorka prodává vouchery v salonu (ostatní části stránky jen vedení)
  { path: '/voucher-confirmation', label: 'Vouchery', roles: ['owner', 'manager', 'administrator'], more: true },
  // s274: poptávky firemních voucherů z webu /firemni-vouchery — stav a poznámka
  { path: '/firemni-poptavky', label: 'Firemní poptávky', roles: ['owner', 'manager'], more: true },
  // s325 (владелец): «Затраты» — на виду, не в «Ещё»
  { path: '/global/expenses', label: 'Náklady', roles: ['owner', 'manager'] },
  // EET 2.0: odeslané tržby, neodeslané, porovnání s návštěvami — jen majitel
  { path: '/global/eet', label: 'EET', roles: ['owner'], more: true },
  { path: '/email-campaign', label: 'Email kampaň', roles: ['owner'], more: true },
  { path: '/global/loyalty', label: 'Věrnostní program', roles: ['owner', 'manager'], more: true },
  {
    path: '/global/client-duplicates',
    label: 'Duplicity klientů',
    roles: ['owner', 'manager', 'administrator'],
    more: true,
  },
  { path: '/global/reviews', label: 'Google Reviews', roles: ['owner', 'manager'], more: true },
  { path: '/global/error-logs', label: 'Error Logs', roles: ['owner', 'manager'], more: true },
  // «Мои данные» (фаза 2 карточки): своя карточка, только чтение; у владельца карточки нет
  { path: '/me', label: 'Moje údaje', roles: ['manager', 'administrator', 'master'], more: true },
]

// Модуль глазами одной роли: `more` уже решён для неё (boolean)
export type RoleModuleDef = Omit<ModuleDef, 'more'> & { more?: boolean }

// Модули, доступные роли (порядок = порядок в меню)
export const modulesForRole = (role: UserRole | null): RoleModuleDef[] =>
  role
    ? MODULES.filter((m) => m.roles.includes(role)).map((m) =>
        Array.isArray(m.more) ? { ...m, more: m.more.includes(role) } : (m as RoleModuleDef),
      )
    : []

// Доступ роли к модулю по его каноническому path
export const canAccessModule = (path: string, role: string | null): boolean => {
  const mod = MODULES.find((m) => m.path === path)
  return !!mod && !!role && mod.roles.includes(role as UserRole)
}

// Роли, которым разрешён текущий pathname (для внутристраничного гейта).
// Не найден в реестре → консервативный дефолт: только руководство (владелец + управляющая).
export const rolesForPathname = (pathname: string): UserRole[] => {
  const mod = MODULES.find(
    (m) => pathname === m.path || (m.hasTabs && pathname.startsWith(`${m.path}/`)),
  )
  if (!mod) return ['owner', 'manager']
  const tab = pathname.startsWith(`${mod.path}/`) ? pathname.slice(mod.path.length + 1).split('/')[0] : ''
  return mod.tabRoles?.[tab] ?? mod.roles
}

// Видит ли роль вкладку модуля (саб-меню шапки)
export const canSeeTab = (basePath: string, tab: string, role: string | null): boolean =>
  !!role && (rolesForPathname(`${basePath}/${tab}`) as string[]).includes(role)
