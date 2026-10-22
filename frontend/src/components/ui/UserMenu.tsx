import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  User,
  KeyRound,
  Activity,
  LogOut,
  Building2,
  ChevronDown,
  ShieldAlert,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export const UserMenu: React.FC = () => {
  const { user, company, logout } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { showToast } = useToast();

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const handleLogout = async () => {
    setIsOpen(false);
    showToast('Signing out of Jaazex ERP...', 'info');
    await logout();
    navigate('/login', { replace: true });
  };

  const getInitials = (name?: string) => {
    if (!name) return 'U';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  return (
    <div className="relative" ref={menuRef}>
      {/* Trigger Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center space-x-2 p-1.5 rounded-lg hover:bg-slate-800 transition focus:outline-none focus:ring-2 focus:ring-blue-500/40 text-left"
        aria-label="User navigation menu"
      >
        <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center font-bold text-xs text-white shadow-sm ring-1 ring-white/10">
          {getInitials(user?.fullName)}
        </div>
        <div className="hidden xl:flex flex-col text-left">
          <span className="text-xs font-semibold text-white max-w-[120px] truncate leading-tight">
            {user?.fullName || 'User'}
          </span>
          <span className="text-[10px] text-slate-400 font-mono leading-tight">
            {user?.role || 'USER'}
          </span>
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 hidden sm:block ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute right-0 mt-2 w-64 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150 divide-y divide-slate-800">
          {/* User & Company Identity Header */}
          <div className="p-3.5 bg-slate-950/50">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center font-bold text-sm text-white shadow-md">
                {getInitials(user?.fullName)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {user?.fullName || 'Administrator'}
                </p>
                <p className="text-[11px] text-slate-400 truncate font-mono">
                  {user?.email}
                </p>
                <div className="mt-1 flex items-center space-x-1.5">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-400 border border-blue-500/30">
                    {user?.role || 'USER'}
                  </span>
                </div>
              </div>
            </div>

            {/* Current Tenant Pill */}
            <div className="mt-3 pt-2.5 border-t border-slate-800 flex items-center justify-between text-[11px]">
              <div className="flex items-center space-x-1.5 text-slate-400 truncate">
                <Building2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span className="truncate max-w-[130px] font-medium text-slate-300">
                  {company?.name || 'Workspace'}
                </span>
              </div>
              <span className="font-mono text-[10px] text-indigo-400 bg-indigo-500/10 px-1.5 py-0.5 rounded border border-indigo-500/20 shrink-0">
                {company?.companyCode || 'TENANT'}
              </span>
            </div>
          </div>

          {/* Navigation Links */}
          <div className="p-1.5 text-xs">
            {/* Super Admin Control Center Portal (Only for SUPER_ADMIN) */}
            {user?.role === 'SUPER_ADMIN' && (
              <button
                onClick={() => {
                  setIsOpen(false);
                  navigate('/super-admin');
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:text-white transition text-left border border-amber-500/20 font-semibold mb-1"
              >
                <div className="flex items-center space-x-2.5">
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>SaaS Control Center</span>
                </div>
                <span className="text-[9px] font-mono font-bold bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded border border-amber-500/30">
                  SUPER ADMIN
                </span>
              </button>
            )}

            <button
              onClick={() => {
                setIsOpen(false);
                navigate('/workspace');
              }}
              className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition text-left"
            >
              <User className="w-4 h-4 text-slate-400" />
              <span>Workspace Profile</span>
            </button>

            <button
              onClick={() => {
                setIsOpen(false);
                navigate('/workspace/security');
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition text-left"
            >
              <div className="flex items-center space-x-2.5">
                <KeyRound className="w-4 h-4 text-emerald-400" />
                <span>Security &amp; Permissions</span>
              </div>
              <span className="text-[10px] font-mono bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded border border-emerald-500/20">
                22 Perms
              </span>
            </button>

            <button
              onClick={() => {
                setIsOpen(false);
                navigate('/workspace/health');
              }}
              className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition text-left"
            >
              <Activity className="w-4 h-4 text-blue-400" />
              <span>System Health &amp; DB Latency</span>
            </button>
          </div>

          {/* Sign Out */}
          <div className="p-1.5">
            <button
              onClick={handleLogout}
              className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition text-xs font-medium text-left"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out of Jaazex ERP</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
