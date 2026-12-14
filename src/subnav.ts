// Реестр саб-навигации (вторая строка шапки) для модулей с URL-табами.
// Табы отсюда рендерит AdminHeader (полоса под главным меню), а страницы-layout'ы
// модулей (AnalyticsPage/TeamPage) берут отсюда подпись активного таба для заголовка.
// Новый таб = строка здесь + роут в App.tsx.

interface SubTab {
  to: string
  label: string
}

export interface SubnavDef {
  basePath: string
  moduleLabel: string
  tabs: SubTab[]
}

export const SUBNAV: SubnavDef[] = [
  {
    basePath: '/global/analytics',
    moduleLabel: 'Analytika',
    tabs: [
      { to: 'forecast', label: 'Prognóza' },
      { to: 'procedures', label: 'Statistika procedur' },
      { to: 'global-stats', label: 'Celkové statistiky' },
      { to: 'overview', label: 'Týdenní přehled' },
      { to: 'charts', label: 'Týdenní grafy' },
      { to: 'clients', label: 'Noví vs. opakovaní' },
      { to: 'sources', label: 'Zdroje rezervací' },
      // только владелец — tabRoles в moduleAccess.ts
      { to: 'ads', label: 'Ekonomika reklamy' },
      { to: 'sleeping', label: 'Spící klienti' },
      { to: 'comeback', label: 'Připomínky návštěvy' },
      { to: 'retention', label: 'Návratnost klientů' },
      { to: 'cancellations', label: 'Zrušené' },
      { to: 'vouchers', label: 'Vouchery' },
    ],
  },
  {
    basePath: '/global/team',
    moduleLabel: 'Tým',
    tabs: [
      { to: 'staff', label: 'Zaměstnanci' },
      // только владелец — tabRoles в moduleAccess.ts
      { to: 'reports', label: 'Výkazy' },
      { to: 'tasks', label: 'Úkoly' },
      { to: 'salaries', label: 'Mzdy' },
      { to: 'corrections', label: 'Úpravy mezd' },
      { to: 'priority', label: 'Priorita masterů' },
      { to: 'time-off', label: 'Nemoci / dovolené' },
      { to: 'shifts', label: 'Směny administrátorek' },
      { to: 'taxes', label: 'Daně' },
      { to: 'load', label: 'Vytížení' },
      { to: 'gaps', label: 'Okna' },
    ],
  },
]

// Саб-навигация для текущего pathname (или undefined — модуль без табов)
export const subnavForPathname = (pathname: string): SubnavDef | undefined =>
  SUBNAV.find((s) => pathname === s.basePath || pathname.startsWith(`${s.basePath}/`))

// Подпись активного таба: первый сегмент после basePath (вложенные пути — карточка
// сотрудника `/global/team/staff/:id` — подписываются своим табом, s226)
export const activeTabLabel = (sub: SubnavDef, pathname: string): string => {
  const seg = pathname.startsWith(`${sub.basePath}/`) ? pathname.slice(sub.basePath.length + 1).split('/')[0] : ''
  return sub.tabs.find((t) => t.to === seg)?.label ?? sub.moduleLabel
}
