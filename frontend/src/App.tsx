import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthenticatedLayout } from './components/AuthenticatedLayout';
import { ModuleErrorBoundary } from './components/ui/ModuleErrorBoundary';
import { PublicLayout } from './components/layout/PublicLayout';
import { HealthDashboard } from './components/HealthDashboard';

// Public Pages
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Activate } from './pages/Activate';

// Workspace & Security Pages (Phase 1 & 2 Verified)
import { WorkspaceOverview } from './pages/WorkspaceOverview';
import { WorkspaceSecurity } from './pages/WorkspaceSecurity';
import { WorkspaceHealth } from './pages/WorkspaceHealth';

// ERP Core Application & Modules (Phase 3 Shell & UI)
import { Dashboard } from './pages/Dashboard';
import { Customers } from './pages/modules/Customers';
import { Suppliers } from './pages/modules/Suppliers';
import { Products } from './pages/modules/Products';
import { Inventory } from './pages/modules/Inventory';
import { Invoices } from './pages/modules/Invoices';
import { Sales } from './pages/modules/Sales';
import { AccountsPayable } from './pages/modules/AccountsPayable';
import { SupplierPayments, SupplierPaymentDetails } from './pages/modules/SupplierPayments';
import { SupplierBills, SupplierBillDetails, NewSupplierBill } from './pages/modules/SupplierBills';
import { Purchases } from './pages/modules/Purchases';
import { Expenses } from './pages/modules/Expenses';
import { Accounting } from './pages/modules/Accounting';
import { Reports } from './pages/modules/Reports';
import { UsersPage } from './pages/modules/Users';
import { SettingsPage } from './pages/modules/Settings';

// SaaS Super Admin & Platform Control Center (Phase 4A)
import { SuperAdminRoute } from './components/SuperAdminRoute';
import { SuperAdminLayout } from './components/layout/SuperAdminLayout';
import { SuperAdminDashboard } from './pages/super-admin/SuperAdminDashboard';
import { SuperAdminCompanies } from './pages/super-admin/SuperAdminCompanies';
import { SuperAdminCompanyDetail } from './pages/super-admin/SuperAdminCompanyDetail';
import { SuperAdminPlans } from './pages/super-admin/SuperAdminPlans';
import { SuperAdminModules } from './pages/super-admin/SuperAdminModules';
import { SuperAdminAuditLogs } from './pages/super-admin/SuperAdminAuditLogs';
import { SuperAdminActivationCodes } from './pages/super-admin/SuperAdminActivationCodes';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 10000,
    },
  },
});

const RootRedirect: React.FC = () => {
  const { user, isAuthenticated, isLoading } = useAuth();
  if (isLoading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.role === 'SUPER_ADMIN') return <Navigate to="/super-admin" replace />;
  return <Navigate to="/dashboard" replace />;
};

export const AppContent: React.FC = () => {
  return (
    <Routes>
      {/* Public Authentication & Health Routes with Landing Layout */}
      <Route element={<PublicLayout />}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/activate" element={<Activate />} />
        <Route
          path="/health"
          element={
            <div className="py-8 px-4 max-w-7xl mx-auto w-full">
              <HealthDashboard onStatusChange={() => {}} />
            </div>
          }
        />
      </Route>

      {/* Authenticated ERP Application Shell (Sidebar + TopHeader + Modules) */}
      <Route
        element={
          <ProtectedRoute>
            <AuthenticatedLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/workspace" element={<WorkspaceOverview />} />
        <Route path="/workspace/security" element={<WorkspaceSecurity />} />
        <Route path="/workspace/health" element={<WorkspaceHealth />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/suppliers" element={<Suppliers />} />
        <Route path="/products" element={<Products />} />
        <Route path="/inventory" element={<Inventory />} />
        <Route path="/invoices" element={<Invoices />} />
        <Route path="/sales" element={<Sales />} />
        <Route path="/purchases" element={<Purchases />} />
        <Route path="/purchases/accounts-payable" element={<AccountsPayable />} />
        <Route path="/purchases/supplier-payments" element={<SupplierPayments />} />
        <Route path="/purchases/supplier-payments/:id" element={<SupplierPaymentDetails />} />
        <Route path="/purchases/supplier-bills" element={<SupplierBills />} />
        <Route path="/purchases/supplier-bills/new" element={<NewSupplierBill />} />
        <Route path="/purchases/supplier-bills/:id" element={<SupplierBillDetails />} />
        <Route path="/expenses" element={<Expenses />} />
        <Route path="/accounting" element={<Accounting />} />
        <Route path="/reports" element={<ModuleErrorBoundary moduleName="Reports"><Reports /></ModuleErrorBoundary>} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>

      {/* SaaS Super Admin & Platform Control Center (Protected by SuperAdminRoute) */}
      <Route element={<SuperAdminRoute />}>
        <Route element={<SuperAdminLayout />}>
          <Route path="/super-admin" element={<SuperAdminDashboard />} />
          <Route path="/super-admin/companies" element={<SuperAdminCompanies />} />
          <Route path="/super-admin/companies/:id" element={<SuperAdminCompanyDetail />} />
          <Route path="/super-admin/plans" element={<SuperAdminPlans />} />
          <Route path="/super-admin/activation-codes" element={<SuperAdminActivationCodes />} />
          <Route path="/super-admin/modules" element={<SuperAdminModules />} />
          <Route path="/super-admin/audit-logs" element={<SuperAdminAuditLogs />} />
        </Route>
      </Route>

      {/* Root & Catch-All Navigation */}
      <Route path="/" element={<RootRedirect />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <AppContent />
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
};

export default App;
