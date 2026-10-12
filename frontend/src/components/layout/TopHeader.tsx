import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { Breadcrumbs } from '../ui/Breadcrumbs';
import { NotificationPanel } from '../ui/NotificationPanel';
import { UserMenu } from '../ui/UserMenu';
import {
  Menu,
  Search,
  Building2,
  Globe,
} from 'lucide-react';

interface TopHeaderProps {
  onOpenMobileSidebar: () => void;
  onOpenSearch: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  onOpenMobileSidebar,
  onOpenSearch,
}) => {
  const { company } = useAuth();

  return (
    <header className="sticky top-0 z-30 h-16 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 flex items-center justify-between shrink-0">
      {/* Left Section: Mobile Menu Trigger + Breadcrumbs */}
      <div className="flex items-center space-x-3 sm:space-x-4 min-w-0">
        <button
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="hidden sm:block min-w-0">
          <Breadcrumbs />
        </div>
      </div>

      {/* Center Section: Global Search Bar Trigger */}
      <div className="flex-1 max-w-md mx-4 hidden md:block">
        <button
          onClick={onOpenSearch}
          className="w-full flex items-center justify-between px-3.5 py-1.5 rounded-xl bg-slate-950/60 border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700 hover:bg-slate-950 transition text-xs shadow-inner group"
        >
          <div className="flex items-center space-x-2">
            <Search className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-400 transition-colors" />
            <span>Search modules, customers, invoices, products...</span>
          </div>
          <kbd className="hidden lg:inline-flex items-center space-x-1 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300">
            <span>Ctrl</span>
            <span>+</span>
            <span>K</span>
          </kbd>
        </button>
      </div>

      {/* Right Section: Mobile Search Button + Tenant Context Badge + Notifications + User Menu */}
      <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
        {/* Mobile Search Button */}
        <button
          onClick={onOpenSearch}
          className="md:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          title="Search"
          aria-label="Search"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Tenant Context Badge */}
        <div className="hidden lg:flex items-center space-x-2 px-3 py-1 rounded-lg bg-slate-800/80 border border-slate-700/80">
          <Building2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <div className="text-left leading-none">
            <span className="text-xs font-semibold text-white block max-w-[130px] truncate">
              {company?.name || 'Workspace'}
            </span>
            <span className="font-mono text-[9px] text-indigo-300 font-medium">
              {company?.companyCode}
            </span>
          </div>
          <div className="flex items-center space-x-1 pl-2 border-l border-slate-700">
            <Globe className="w-3 h-3 text-emerald-400" />
            <span className="text-[10px] font-mono font-bold text-slate-200">
              {company?.country === 'UAE' ? 'UAE' : 'IND'}
            </span>
            <span className="text-[10px] font-mono px-1 py-0.2 rounded bg-slate-900 text-blue-300 border border-slate-700">
              {company?.currency || 'INR'}
            </span>
          </div>
        </div>

        {/* Real-time Notifications */}
        <NotificationPanel />

        {/* User Account Menu */}
        <UserMenu />
      </div>
    </header>
  );
};
