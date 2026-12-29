import { createBrowserRouter, RouterProvider, Routes, Route, Navigate } from 'react-router-dom';
import { LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { AuthProvider } from './contexts/AuthContext';
import { ShiftRequestsProvider } from './contexts/ShiftRequestsContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';
import Layout from './components/Layout';
import Navbar from './components/Navbar';
import LoginPage from './pages/LoginPage';
import MicrosoftCallback from './pages/MicrosoftCallback';
import Dashboard from './pages/Dashboard';
import EmployeeList from './pages/EmployeeList';
import EmployeeForm from './pages/EmployeeForm';
import ViewSchedules from './pages/ViewSchedules';
import PayCycleSchedule from './pages/PayCycleScheduleView';
import ArchivedPayCycleView from './pages/ArchivedPayCycleView';
import ServiceStatsView from './pages/ServiceStatsView';
import EmpStatsView from './pages/EmpStatsView';
import ShiftRequestsPage from './pages/ShiftRequestsPage';
import ShiftTemplatesList from './pages/ShiftTemplatesList';
import ShiftTemplateForm from './pages/ShiftTemplateForm';
import ManageShiftTypes from './pages/ManageShiftTypes';
import ManageServices from './pages/ManageServices';
import StandingPins from './pages/StandingPins';
import WorkPatterns from './pages/WorkPatterns';
import SolverSettings from './pages/SolverSettings';
import CompareRotas from './pages/CompareRotas';
import UsersAdminPage from './pages/UsersAdminPage';
import { AxiosInterceptorSetup } from './components/AxiosInterceptorSetup';

// The app runs inside a data router (createBrowserRouter) rather than
// <BrowserRouter> so screens can use useBlocker — the rota screen uses it to
// warn before leaving with unsaved changes. All routes still live in the
// <Routes> below, under one catch-all route.
const router = createBrowserRouter([
  { path: '*', element: <ErrorBoundary><AppRoutes /></ErrorBoundary> },
]);

export default function App() {
  return (
    <ErrorBoundary>
      <LocalizationProvider dateAdapter={AdapterDateFns}>
        <RouterProvider router={router} />
      </LocalizationProvider>
    </ErrorBoundary>
  );
}

function AppRoutes() {
  return (
          <AuthProvider>
            <AxiosInterceptorSetup />
            <ShiftRequestsProvider>
              <Navbar />
              <Routes>
              {/* Public Routes */}
              <Route path="/" element={<Navigate to="/dashboard" />} />
              <Route path="/login" element={<LoginPage />} />
              {/* Microsoft sign-in landing — must be public (the user has no
                  PASETO yet at this point). The component reads the MSAL
                  redirect response, exchanges the ID token for a PASETO via
                  /api/auth/microsoft, and navigates onward. */}
              <Route path="/auth/microsoft/callback" element={<MicrosoftCallback />} />

              {/* Protected Routes - Wrapped in Layout */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Dashboard />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              {/* Employee Management */}
              <Route
                path="/employees"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <EmployeeList />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/employees/create"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <EmployeeForm />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/employees/edit/:id"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <EmployeeForm />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route path="/shift-templates" element={<ProtectedRoute>
                    <Layout><ShiftTemplatesList /> </Layout>
                  </ProtectedRoute>}/>

              <Route path="/shift-templates/new" element={<ProtectedRoute>
                    <Layout><ShiftTemplateForm /></Layout>
                  </ProtectedRoute>} />
              <Route path="/shift-types" element={<ProtectedRoute>
                    <Layout><ManageShiftTypes /></Layout>
                  </ProtectedRoute>} />
              <Route path="/services" element={<ProtectedRoute>
                    <Layout><ManageServices /></Layout>
                  </ProtectedRoute>} />
              <Route path="/standing-pins" element={<ProtectedRoute>
                    <Layout><StandingPins /></Layout>
                  </ProtectedRoute>} />
              <Route path="/work-patterns" element={<ProtectedRoute>
                    <Layout><WorkPatterns /></Layout>
                  </ProtectedRoute>} />
              <Route path="/solver-settings" element={<ProtectedRoute>
                    <Layout><SolverSettings /></Layout>
                  </ProtectedRoute>} />
              <Route path="/compare-rotas" element={<ProtectedRoute>
                    <Layout><CompareRotas /></Layout>
                  </ProtectedRoute>} />
              <Route path="/shift-templates/edit/:id" element={<ProtectedRoute>
                    <Layout><ShiftTemplateForm /></Layout>
                  </ProtectedRoute>} />
              {/* Scheduling */}
              <Route
                path="/paycycleSchedule"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <PayCycleSchedule />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/paycycleSchedule/archived"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <ArchivedPayCycleView />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/schedules"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <ViewSchedules />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              {/* Statistics */}
              <Route
                path="/servicestats"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <ServiceStatsView />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empstats"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <EmpStatsView />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/shift-requests"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <ShiftRequestsPage />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              {/* User management — ADMIN or OPS_MANAGER only. Server-side
                  enforcement is still the source of truth; the UI hides it. */}
              <Route
                path="/admin/users"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <UsersAdminPage />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              </Routes>
            </ShiftRequestsProvider>
          </AuthProvider>
  );
}


