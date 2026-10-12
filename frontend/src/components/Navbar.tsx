import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Layers, Globe, LogIn, LogOut, Building2, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface NavbarProps {
  apiStatus: 'healthy' | 'degraded' | 'loading' | 'error';
}

export const Navbar: React.FC<NavbarProps> = ({ apiStatus }) => {
  const { isAuthenticated, company, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-50 bg-slate-900 border-b border-slate-800 text-white shadow-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand identity */}
        <Link
          to={isAuthenticated ? '/workspace' : '/login'}
          className="flex items-center space-x-3 group"
        >
          <div className="w-10 h-10 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center font-bold text-lg text-white shadow-md shadow-blue-500/20 group-hover:scale-105 transition-transform">
            J
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-bold text-lg tracking-tight text-white">JAAZEX</span>
              <span className="text-blue-400 font-semibold text-lg tracking-tight">ERP</span>
              <span className="px-2 py-0.5 text-xs font-semibold uppercase tracking-wider rounded bg-blue-500/20 text-blue-300 border border-blue-500/30">
                SaaS
              </span>
            </div>
            <p className="text-xs text-slate-400">Jaazex Technologies</p>
          </div>
        </Link>

        {/* Phase & Region badges */}
        <div className="hidden lg:flex items-center space-x-4">
          <div className="flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-xs text-slate-300">
            <Layers className="w-3.5 h-3.5 text-blue-400" />
            <span>Phase 2: Auth &amp; Security</span>
          </div>
          <div className="flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-xs text-slate-300">
            <Globe className="w-3.5 h-3.5 text-emerald-400" />
            <span>India (INR) &amp; UAE (AED)</span>
          </div>
        </div>

        {/* Navigation links & status */}
        <div className="flex items-center space-x-3 sm:space-x-4">
          {/* Live API status indicator */}
          <Link
            to="/health"
            className={`flex items-center space-x-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors hover:brightness-110 ${
              apiStatus === 'healthy'
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : apiStatus === 'degraded'
                ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                : apiStatus === 'loading'
                ? 'bg-blue-500/10 text-blue-300 border-blue-500/30'
                : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
            }`}
            title="View API & Database Health Diagnostics"
          >
            <span className="relative flex h-2 w-2">
              <span
                className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                  apiStatus === 'healthy'
                    ? 'bg-emerald-400'
                    : apiStatus === 'degraded'
                    ? 'bg-amber-400'
                    : apiStatus === 'loading'
                    ? 'bg-blue-400'
                    : 'bg-rose-400'
                }`}
              ></span>
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  apiStatus === 'healthy'
                    ? 'bg-emerald-500'
                    : apiStatus === 'degraded'
                    ? 'bg-amber-500'
                    : apiStatus === 'loading'
                    ? 'bg-blue-500'
                    : 'bg-rose-500'
                }`}
              ></span>
            </span>
            <span className="capitalize hidden sm:inline">
              {apiStatus === 'healthy' && 'API Operational'}
              {apiStatus === 'degraded' && 'API Degraded'}
              {apiStatus === 'loading' && 'Connecting...'}
              {apiStatus === 'error' && 'API Offline'}
            </span>
          </Link>

          {/* Authenticated Controls */}
          {isAuthenticated ? (
            <div className="flex items-center space-x-3">
              <Link
                to="/workspace"
                className="hidden sm:flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-blue-600/20 text-blue-300 border border-blue-500/30 text-xs font-medium hover:bg-blue-600/30 transition"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span className="max-w-[120px] truncate">{company?.name}</span>
              </Link>
              <button
                onClick={handleLogout}
                className="flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 border border-slate-700 text-xs font-medium hover:text-white hover:bg-slate-700 transition"
              >
                <LogOut className="w-3.5 h-3.5 text-rose-400" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center space-x-2">
              <Link
                to="/activate"
                className="hidden md:flex items-center space-x-1 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white transition"
              >
                <KeyRound className="w-3.5 h-3.5 text-indigo-400" />
                <span>Verify Code</span>
              </Link>
              <Link
                to="/register"
                className="hidden sm:flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200 hover:text-white hover:bg-slate-700 transition"
              >
                <span>Onboard</span>
              </Link>
              <Link
                to="/login"
                className="flex items-center space-x-1 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-xs text-white font-medium hover:from-blue-500 hover:to-indigo-500 transition shadow-sm"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
