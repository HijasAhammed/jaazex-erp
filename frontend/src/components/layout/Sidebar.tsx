import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { usePurchasingAccess } from '../../hooks/usePurchasingAccess';
import { useAuth } from '../../context/AuthContext';
import {
  LayoutDashboard,
  Building2,
  Users,
  ShoppingCart,
  Receipt,
  Boxes,
  Warehouse,
  PackageCheck,
  Wallet,
  BarChart3,
  BookOpen,
  UserCheck,
  KeyRound,
  Settings,
  Activity,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

interface SidebarProps {
  isCollapsed: boolean;
  setIsCollapsed: (collapsed: boolean) => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

interface NavItem {
  name: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
  purchasingFinance?: boolean;
  additionalPermission?: string;
  badge?: string;
  badgeColor?: string;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  isCollapsed,
  setIsCollapsed,
  mobileOpen,
  setMobileOpen,
}) => {
  const { user, company } = useAuth();
  const location = useLocation();
  const purchasingAccess = usePurchasingAccess();

  const userPerms = Array.isArray(user?.permissions) ? user.permissions : [];
  const isAdmin = user?.role === 'COMPANY_ADMIN';

  const hasAccess = (permission?: string) => {
    if (!permission) return true;
    if (isAdmin) return true;
    return userPerms.includes(permission);
  };

  const navSections: NavSection[] = [
    {
      title: 'WORKSPACE',
      items: [
        { name: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
        { name: 'Tenant Overview', to: '/workspace', icon: Building2 },
      ],
    },
    {
      title: 'SALES & CRM',
      items: [
        { name: 'Customers', to: '/customers', icon: Users, permission: 'customers.read' },
        { name: 'Sales Orders', to: '/sales', icon: ShoppingCart, permission: 'invoices.read' },
        { name: 'Invoices', to: '/invoices', icon: Receipt, permission: 'invoices.read', badge: 'Active' },
      ],
    },
    {
      title: 'INVENTORY & SUPPLY',
      items: [
        { name: 'Products Catalog', to: '/products', icon: Boxes, permission: 'products.read' },
        { name: 'Suppliers', to: '/suppliers', icon: PackageCheck, permission: 'suppliers.read' },
        { name: 'Inventory Control', to: '/inventory', icon: Warehouse, permission: 'inventory.read' },
        { name: 'Expenses', to: '/expenses', icon: Wallet, permission: 'expenses.read' },
      ],
    },
    {
      title: 'PURCHASING',
      items: [
        { name: 'Accounts Payable', to: '/purchases/accounts-payable', icon: BarChart3, permission: 'supplier_payments.read', additionalPermission: 'supplier_invoices.read', purchasingFinance: true },
        { name: 'Supplier Payments', to: '/purchases/supplier-payments', icon: Wallet, permission: 'supplier_payments.read', purchasingFinance: true },
        { name: 'Supplier Bills', to: '/purchases/supplier-bills', icon: Receipt, permission: 'supplier_invoices.read', purchasingFinance: true },
        { name: 'Purchases', to: '/purchases', icon: PackageCheck, permission: 'inventory.read' },
      ],
    },
    {
      title: 'FINANCE & REPORTS',
      items: [
        { name: 'General Ledger', to: '/accounting', icon: BookOpen, permission: 'accounting.read' },
        { name: 'Reports & Analytics', to: '/reports', icon: BarChart3, permission: 'reports.read' },
      ],
    },
    {
      title: 'ADMINISTRATION',
      items: [
        { name: 'Team Members', to: '/users', icon: UserCheck, permission: 'users.read' },
        { name: 'Security & Roles', to: '/workspace/security', icon: KeyRound, permission: 'roles.read', badge: '22 Perms' },
        { name: 'Company Settings', to: '/settings', icon: Settings, permission: 'settings.manage' },
      ],
    },
    {
      title: 'SYSTEM',
      items: [
        { name: 'Health & Diagnostics', to: '/workspace/health', icon: Activity },
      ],
    },
  ];

  const handleNavClick = () => {
    if (mobileOpen) {
      setMobileOpen(false);
    }
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden transition-opacity"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed lg:static top-0 bottom-0 left-0 z-50 flex flex-col bg-slate-900 border-r border-slate-800 transition-all duration-300 ease-in-out select-none ${
          mobileOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'
        } ${isCollapsed ? 'lg:w-20' : 'lg:w-64'}`}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800/90 bg-slate-900 shrink-0">
          <NavLink
            to="/dashboard"
            onClick={handleNavClick}
            className="flex items-center space-x-3 group overflow-hidden"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center font-bold text-base text-white shadow-md shadow-blue-500/20 shrink-0 group-hover:scale-105 transition-transform">
              J
            </div>
            {!isCollapsed && (
              <div className="min-w-0 transition-opacity duration-200">
                <div className="flex items-center space-x-1.5">
                  <span className="font-extrabold text-base tracking-tight text-white">JAAZEX</span>
                  <span className="text-blue-400 font-semibold text-base tracking-tight">ERP</span>
                </div>
                <p className="text-[10px] text-slate-400 font-medium tracking-wide truncate">
                  Enterprise Cloud v1.0
                </p>
              </div>
            )}
          </NavLink>

          {/* Desktop Collapse Toggle in header (when not collapsed) */}
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Tenant Information Bar */}
        {!isCollapsed ? (
          <div className="p-3 bg-slate-950/40 border-b border-slate-800/70 shrink-0">
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-white truncate">
                  {company?.name || 'Jaazex Tenant'}
                </p>
                <p className="text-[10px] font-mono text-indigo-400 font-medium truncate">
                  {company?.companyCode || 'JZX-SYS-000000'}
                </p>
              </div>
              <span className="text-[10px] px-1.5 py-0.5 rounded font-mono font-semibold bg-blue-500/10 text-blue-300 border border-blue-500/20 shrink-0 ml-1">
                {company?.currency || 'INR'}
              </span>
            </div>
          </div>
        ) : (
          <div className="py-2 flex justify-center border-b border-slate-800/70 shrink-0" title={`${company?.name} (${company?.companyCode})`}>
            <span className="text-[9px] px-1 py-0.5 rounded font-mono font-bold bg-blue-500/10 text-blue-300 border border-blue-500/20">
              {company?.currency || 'INR'}
            </span>
          </div>
        )}

        {/* Nav Sections List */}
        <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5 scrollbar-thin scrollbar-thumb-slate-800">
          {navSections.map((section) => {
            const accessibleItems = section.items.filter((item) => item.purchasingFinance ? purchasingAccess.enabled && (user?.role === 'SUPER_ADMIN' || (userPerms.includes(item.permission!) && (!item.additionalPermission || userPerms.includes(item.additionalPermission)))) : hasAccess(item.permission));
            if (accessibleItems.length === 0) return null;

            return (
              <div key={section.title} className="space-y-1">
                {/* Section Title */}
                {!isCollapsed ? (
                  <h3 className="px-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    {section.title}
                  </h3>
                ) : (
                  <div className="h-2" />
                )}

                {/* Section Items */}
                <div className="space-y-0.5">
                  {accessibleItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = location.pathname === item.to || (item.to !== '/dashboard' && item.to !== '/workspace' && location.pathname.startsWith(item.to));

                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={handleNavClick}
                        title={isCollapsed ? item.name : undefined}
                        className={`group relative flex items-center rounded-lg text-xs font-medium transition-all duration-150 ${
                          isCollapsed ? 'justify-center p-2.5' : 'px-3 py-2 space-x-3'
                        } ${
                          isActive
                            ? 'bg-blue-600/15 text-blue-400 font-semibold shadow-xs ring-1 ring-blue-500/20'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                        }`}
                      >
                        {/* Active vertical accent bar */}
                        {isActive && (
                          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 rounded-r bg-blue-500" />
                        )}

                        <Icon
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            isActive
                              ? 'text-blue-400'
                              : 'text-slate-400 group-hover:text-slate-200'
                          }`}
                        />

                        {!isCollapsed && (
                          <div className="flex-1 flex items-center justify-between min-w-0">
                            <span className="truncate">{item.name}</span>
                            {item.badge && (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-medium shrink-0 ml-1.5 ${
                                  isActive
                                    ? 'bg-blue-500/20 text-blue-300'
                                    : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </div>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer / System Status Card */}
        <div className="p-3 border-t border-slate-800/80 bg-slate-900 shrink-0">
          {!isCollapsed ? (
            <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800/80 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[11px] font-medium text-slate-300">Tenant Online</span>
              </div>
              <span className="text-[10px] font-mono text-slate-400">PostgreSQL</span>
            </div>
          ) : (
            <div className="flex justify-center" title="PostgreSQL Multi-Tenant Active">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
