import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { lazy, Suspense, useEffect } from 'react'
import Login from './pages/Login'
import AdminLayout from './pages/dashboard/AdminLayout'
import { AppProvider } from './context/AppContext'
import { enforceActiveSession, getSessionRole } from './services/auth'
import { isManagement } from './types/admin'
import { canAccessModule } from './moduleAccess'

const AdminPage = lazy(() => import('./pages/dashboard/AdminPage'))
const GlobalPage = lazy(() => import('./pages/global/GlobalPage'))
const ExpensesPage = lazy(() => import('./pages/global/ExpensesPage'))
const VoucherConfirmationPage = lazy(() => import('./pages/voucher-confirmation/VoucherConfirmationPage'))
const FirmInquiriesPage = lazy(() => import('./pages/firm-inquiries/FirmInquiriesPage'))
const EmailCampaignPage = lazy(() => import('./pages/email-campaign/EmailCampaignPage'))
const AdministratorCabinetPage = lazy(() => import('./pages/administrator/AdministratorCabinetPage'))
const ShiftClosePage = lazy(() => import('./pages/global/ShiftClosePage'))
const ReviewSyncPage = lazy(() => import('./pages/global/ReviewSyncPage'))
const EetPage = lazy(() => import('./pages/global/eet/EetPage'))
const ErrorLogsPage = lazy(() => import('./pages/global/ErrorLogsPage'))
const ClientDuplicatesPage = lazy(() => import('./pages/global/ClientDuplicatesPage'))
const LoyaltyPage = lazy(() => import('./pages/global/LoyaltyPage'))
// Unified analytics module — layout with URL sub-route tabs
const AnalyticsPage = lazy(() => import('./pages/global/analytics/AnalyticsPage'))
const AnalyticsOverviewTab = lazy(() => import('./pages/global/analytics/tabs/OverviewTab'))
const AnalyticsProceduresTab = lazy(() => import('./pages/global/analytics/tabs/ProceduresTab'))
const AnalyticsChartsTab = lazy(() => import('./pages/global/analytics/tabs/ChartsTab'))
const AnalyticsClientsTab = lazy(() => import('./pages/global/analytics/tabs/ClientsTab'))
const AnalyticsSourcesTab = lazy(() => import('./pages/global/analytics/tabs/SourcesTab'))
const AnalyticsAdsTab = lazy(() => import('./pages/global/analytics/tabs/AdEconomicsTab'))
const AnalyticsSleepingTab = lazy(() => import('./pages/global/analytics/tabs/SleepingTab'))
const AnalyticsComebackTab = lazy(() => import('./pages/global/analytics/tabs/ComebackTab'))
const AnalyticsRetentionTab = lazy(() => import('./pages/global/analytics/tabs/RetentionTab'))
const AnalyticsForecastTab = lazy(() => import('./pages/global/analytics/tabs/ForecastTab'))
const AnalyticsCancellationsTab = lazy(
  () => import('./pages/global/analytics/tabs/CancellationsTab'),
)
const AnalyticsVouchersTab = lazy(() => import('./pages/global/analytics/tabs/VouchersTab'))
const AnalyticsGlobalStatsTab = lazy(
  () => import('./pages/global/analytics/tabs/GlobalStatsTab'),
)
// Unified team module — layout with URL sub-route tabs
const TeamPage = lazy(() => import('./pages/global/team/TeamPage'))
const TeamStaffTab = lazy(() => import('./pages/global/team/tabs/StaffTab'))
const TeamReportsTab = lazy(() => import('./pages/global/team/tabs/ReportsTab'))
const TeamTasksTab = lazy(() => import('./pages/global/team/tabs/TasksTab'))
const TeamStaffCardPage = lazy(() => import('./pages/global/team/tabs/staff/StaffCardPage'))
const TeamNewStaffPage = lazy(() => import('./pages/global/team/tabs/staff/NewStaffPage'))
const TeamSalariesTab = lazy(() => import('./pages/global/team/tabs/SalariesTab'))
const TeamPriorityTab = lazy(() => import('./pages/global/team/tabs/PriorityTab'))
const TeamTimeOffTab = lazy(() => import('./pages/global/team/tabs/TimeOffTab'))
const TeamCorrectionsTab = lazy(() => import('./pages/global/team/tabs/CorrectionsTab'))
const TeamShiftsTab = lazy(() => import('./pages/global/team/tabs/ShiftsTab'))
const TeamTaxesTab = lazy(() => import('./pages/global/team/tabs/TaxesTab'))
const TeamLoadTab = lazy(() => import('./pages/global/team/tabs/LoadTab'))
const TeamGapsTab = lazy(() => import('./pages/global/team/tabs/GapsTab'))
// Own-booking (фаза 2, каркас): календарь по зеркалу Noona
const CalendarPage = lazy(() => import('./pages/calendar/CalendarPage'))
// Own-booking (шаг 6.2): редактор собственного каталога услуг
const CatalogPage = lazy(() => import('./pages/global/catalog/CatalogPage'))
const UpsellPage = lazy(() => import('./pages/upsell/UpsellPage'))
const TodayPage = lazy(() => import('./pages/today/TodayPage'))
const SchedulePage = lazy(() => import('./pages/schedule/SchedulePage'))
const MyCardPage = lazy(() => import('./pages/me/MyCardPage'))
const VykazPage = lazy(() => import('./pages/vykaz/VykazPage'))
const SmenaPage = lazy(() => import('./pages/smena/SmenaPage'))
const RozpisPage = lazy(() => import('./pages/rozpis/RozpisPage'))
const StockPage = lazy(() => import('./pages/stock/StockPage'))
const StockItemPage = lazy(() => import('./pages/stock/StockItemPage'))
const StockLocationPage = lazy(() => import('./pages/stock/StockLocationPage'))
const StockPrintPage = lazy(() => import('./pages/stock/StockPrintPage'))

// Получить домашнюю страницу в зависимости от роли
const getHomePageByRole = (role: string | null): string => {
  switch (role) {
    case 'owner':
    case 'manager':
      return '/global'
    case 'administrator':
      return '/administrator-cabinet'
    case 'master':
      return '/'
    default:
      return '/login'
  }
}

// Компонент для защиты маршрутов
const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const userRole = getSessionRole()
  const isAuthenticated = userRole !== null
  const location = useLocation()

  if (!isAuthenticated) {
    // s251: после входа — обратно туда, куда шли (QR-ярлык склада открывает /stock/i/…)
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
  }

  return <>{children}</>
}

// Компонент для защиты маршрутов мастера
const MasterRoute = ({ children }: { children: React.ReactNode }) => {
  const userRole = getSessionRole()
  const isMaster = userRole === 'master'

  if (!isMaster) {
    return <Navigate to={getHomePageByRole(userRole)} replace />
  }

  return <>{children}</>
}

// Компонент для защиты маршрутов администраторов
const AdministratorRoute = ({ children }: { children: React.ReactNode }) => {
  const userRole = getSessionRole()
  const isAdministrator = userRole === 'administrator'

  if (!isAdministrator) {
    return <Navigate to={getHomePageByRole(userRole)} replace />
  }

  return <>{children}</>
}

// Гейт модульных роутов: роли берутся из ЕДИНОГО реестра src/moduleAccess.ts —
// открыть/закрыть модуль для роли = поправить массив roles там (роуты трогать не надо)
const ModuleRoute = ({ module, children }: { module: string; children: React.ReactNode }) => {
  const userRole = getSessionRole()

  if (!canAccessModule(module, userRole)) {
    return <Navigate to={getHomePageByRole(userRole)} replace />
  }

  return <>{children}</>
}

// Компонент для защиты маршрутов руководства (владелец + управляющая, s213)
const ManagementRoute = ({ children }: { children: React.ReactNode }) => {
  const userRole = getSessionRole()

  if (!isManagement(userRole)) {
    return <Navigate to={getHomePageByRole(userRole)} replace />
  }

  return <>{children}</>
}

// «Úkoly» администраторов (s262) с s263 — вкладка модуля «Směna»: `/ukoly[?task=]` → `/smena?tab=ukoly[&task=]`
function UkolyRedirect() {
  const { search } = useLocation()
  const task = new URLSearchParams(search).get('task')
  return <Navigate to={`/smena?tab=ukoly${task ? `&task=${encodeURIComponent(task)}` : ''}`} replace />
}

function App() {
  // Статус учётки (деактивирована / сессия отозвана) — раз в 30 секунд.
  // Это ЕДИНСТВЕННЫЙ регулярный опрос: из Axios-интерсептора проверку убрали,
  // там осталась только реакция на 401 (см. lib/api.ts).
  useEffect(() => {
    enforceActiveSession()
    const intervalId = setInterval(enforceActiveSession, 30000)
    return () => clearInterval(intervalId)
  }, [])

  return (
    <AppProvider>
      <Router>
        <Suspense>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <MasterRoute>
                  <AdminLayout>
                    <AdminPage />
                  </AdminLayout>
                </MasterRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/global"
            element={
              <ProtectedRoute>
                <ManagementRoute>
                  <AdminLayout>
                    <GlobalPage />
                  </AdminLayout>
                </ManagementRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/calendar"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/calendar">
                  <AdminLayout bare>
                    <CalendarPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/today"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/today">
                  <AdminLayout>
                    <TodayPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/vykaz"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/vykaz">
                  <AdminLayout>
                    <VykazPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/smena"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/smena">
                  <AdminLayout>
                    <SmenaPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          {/* s278: недельный график смен — администраторки заполняют сами */}
          <Route
            path="/rozpis"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/rozpis">
                  <AdminLayout>
                    <RozpisPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          {/* s263: «Úkoly» — вкладка «Směna»; старые ссылки (push s262) ведут туда же */}
          <Route
            path="/ukoly"
            element={
              <ProtectedRoute>
                <UkolyRedirect />
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/stock">
                  <AdminLayout>
                    <StockPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock/i/:docId"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/stock">
                  <AdminLayout>
                    <StockItemPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock/l/:slug"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/stock">
                  <AdminLayout>
                    <StockLocationPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/stock/print"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/stock">
                  <StockPrintPage />
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/me"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/me">
                  <AdminLayout>
                    <MyCardPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/schedule"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/schedule">
                  <AdminLayout>
                    <SchedulePage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/upsell"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/upsell">
                  <AdminLayout>
                    <UpsellPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/global/catalog"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/global/catalog">
                  <AdminLayout>
                    <CatalogPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/global/charts"
            element={<Navigate to="/global/analytics" replace />}
          />
          <Route
            path="/global/analytics"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/global/analytics">
                  <AdminLayout>
                    <AnalyticsPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/global/analytics/forecast" replace />} />
            <Route path="overview" element={<AnalyticsOverviewTab />} />
            <Route path="procedures" element={<AnalyticsProceduresTab />} />
            <Route path="charts" element={<AnalyticsChartsTab />} />
            <Route path="clients" element={<AnalyticsClientsTab />} />
            <Route path="sources" element={<AnalyticsSourcesTab />} />
            <Route path="ads" element={<AnalyticsAdsTab />} />
            <Route path="sleeping" element={<AnalyticsSleepingTab />} />
            <Route path="comeback" element={<AnalyticsComebackTab />} />
            <Route path="retention" element={<AnalyticsRetentionTab />} />
            <Route path="forecast" element={<AnalyticsForecastTab />} />
            <Route path="global-stats" element={<AnalyticsGlobalStatsTab />} />
            <Route path="cancellations" element={<AnalyticsCancellationsTab />} />
            <Route path="vouchers" element={<AnalyticsVouchersTab />} />
          </Route>
          {/* Legacy URL redirects — old standalone analytics pages now live as tabs */}
          <Route
            path="/global/weekly-overview"
            element={<Navigate to="/global/analytics/overview" replace />}
          />
          <Route
            path="/global/procedures-stats"
            element={<Navigate to="/global/analytics/procedures" replace />}
          />
          <Route
            path="/global/weekly-charts"
            element={<Navigate to="/global/analytics/charts" replace />}
          />
          <Route
            path="/global/team"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/global/team">
                  <AdminLayout>
                    <TeamPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/global/team/salaries" replace />} />
            <Route path="staff" element={<TeamStaffTab />} />
            <Route path="staff/new" element={<TeamNewStaffPage />} />
            <Route path="staff/:docId" element={<TeamStaffCardPage />} />
            <Route path="reports" element={<TeamReportsTab />} />
            <Route path="tasks" element={<TeamTasksTab />} />
            <Route path="salaries" element={<TeamSalariesTab />} />
            <Route path="priority" element={<TeamPriorityTab />} />
            <Route path="corrections" element={<TeamCorrectionsTab />} />
            <Route path="time-off" element={<TeamTimeOffTab />} />
            <Route path="shifts" element={<TeamShiftsTab />} />
            <Route path="taxes" element={<TeamTaxesTab />} />
            <Route path="load" element={<TeamLoadTab />} />
            <Route path="gaps" element={<TeamGapsTab />} />
            {/* письма «Дозапись в окно» удалены (s197) — старая закладка ведёт в «Окна» */}
            <Route path="cross-sell" element={<Navigate to="/global/team/gaps" replace />} />
          </Route>
          {/* Legacy URL redirects — old standalone pages now live as Team tabs */}
          <Route
            path="/global/salaries"
            element={<Navigate to="/global/team/salaries" replace />}
          />
          <Route
            path="/global/master-priority"
            element={<Navigate to="/global/team/priority" replace />}
          />
          <Route
            path="/global/expenses"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/global/expenses">
                  <AdminLayout>
                    <ExpensesPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/voucher-confirmation"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/voucher-confirmation">
                  <AdminLayout>
                    <VoucherConfirmationPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/firemni-poptavky"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/firemni-poptavky">
                  <AdminLayout>
                    <FirmInquiriesPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/email-campaign"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/email-campaign">
                  <AdminLayout>
                    <EmailCampaignPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/global/shift-close"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/global/shift-close">
                  <AdminLayout>
                    <ShiftClosePage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/global/reviews"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/global/reviews">
                  <AdminLayout>
                    <ReviewSyncPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/global/eet"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/global/eet">
                  <AdminLayout>
                    <EetPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/global/error-logs"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/global/error-logs">
                  <AdminLayout>
                    <ErrorLogsPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/global/client-duplicates"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/global/client-duplicates">
                  <AdminLayout>
                    <ClientDuplicatesPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/global/loyalty"
            element={
              <ProtectedRoute>
                <ModuleRoute module="/global/loyalty">
                  <AdminLayout>
                    <LoyaltyPage />
                  </AdminLayout>
                </ModuleRoute>
              </ProtectedRoute>
            }
          />
          <Route
            path="/administrator-cabinet"
            element={
              <ProtectedRoute>
                <AdministratorRoute>
                  <AdminLayout>
                    <AdministratorCabinetPage />
                  </AdminLayout>
                </AdministratorRoute>
              </ProtectedRoute>
            }
          />
        </Routes>
        </Suspense>
      </Router>
    </AppProvider>
  )
}

export default App
