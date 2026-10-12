import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, Home } from 'lucide-react';

export interface BreadcrumbItem {
  label: string;
  path?: string;
}

interface BreadcrumbsProps {
  items?: BreadcrumbItem[];
}

const ROUTE_NAME_MAP: Record<string, string> = {
  dashboard: 'Dashboard',
  workspace: 'Workspace',
  security: 'Security & Permissions',
  health: 'System Health',
  customers: 'Customers',
  products: 'Products',
  inventory: 'Inventory Overview',
  invoices: 'Invoices',
  sales: 'Sales & Orders',
  purchases: 'Purchases & Suppliers',
  expenses: 'Expenses',
  reports: 'Executive Reports',
  users: 'Team & Access',
  settings: 'Organization Settings',
};

export const Breadcrumbs: React.FC<BreadcrumbsProps> = ({ items }) => {
  const location = useLocation();

  // If explicit items not provided, parse from pathname
  const breadcrumbItems: BreadcrumbItem[] =
    items ||
    location.pathname
      .split('/')
      .filter(Boolean)
      .map((segment, index, arr) => {
        const path = `/${arr.slice(0, index + 1).join('/')}`;
        const label = ROUTE_NAME_MAP[segment.toLowerCase()] || segment.charAt(0).toUpperCase() + segment.slice(1);
        return { label, path: index === arr.length - 1 ? undefined : path };
      });

  return (
    <nav className="flex items-center space-x-1.5 text-xs text-slate-400" aria-label="Breadcrumb">
      <Link
        to="/dashboard"
        className="flex items-center text-slate-400 hover:text-white transition p-1 rounded hover:bg-slate-800"
        title="Dashboard Home"
      >
        <Home className="w-3.5 h-3.5" />
      </Link>

      {breadcrumbItems.map((item, index) => (
        <React.Fragment key={item.label + index}>
          <ChevronRight className="w-3 h-3 text-slate-600 flex-shrink-0" />
          {item.path ? (
            <Link
              to={item.path}
              className="hover:text-white transition font-medium truncate max-w-[140px] sm:max-w-xs"
            >
              {item.label}
            </Link>
          ) : (
            <span className="text-slate-200 font-semibold truncate max-w-[160px] sm:max-w-xs" aria-current="page">
              {item.label}
            </span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
};

