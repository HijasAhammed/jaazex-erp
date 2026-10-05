import React from 'react';
import { Layers, Globe } from 'lucide-react';

interface NavbarProps {
  apiStatus: 'healthy' | 'degraded' | 'loading' | 'error';
}

export const Navbar: React.FC<NavbarProps> = ({ apiStatus }) => {
  return (
    <header className="sticky top-0 z-50 bg-slate-900 border-b border-slate-800 text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand identity */}
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center font-bold text-lg text-white shadow-md shadow-blue-500/20">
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
        </div>

        {/* Phase and market status */}
        <div className="hidden md:flex items-center space-x-4">
          <div className="flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-xs text-slate-300">
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span>Phase 1: Foundation</span>
          </div>
          <div className="flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-xs text-slate-300">
            <Globe className="w-3.5 h-3.5 text-emerald-400" />
            <span>India (INR/GST) &amp; UAE (AED/VAT)</span>
          </div>
        </div>

        {/* Live API status indicator */}
        <div className="flex items-center space-x-3">
          <div
            className={`flex items-center space-x-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              apiStatus === 'healthy'
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : apiStatus === 'degraded'
                ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                : apiStatus === 'loading'
                ? 'bg-blue-500/10 text-blue-300 border-blue-500/30'
                : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
            }`}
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
            <span className="capitalize">
              {apiStatus === 'healthy' && 'API Operational'}
              {apiStatus === 'degraded' && 'API Degraded'}
              {apiStatus === 'loading' && 'Connecting...'}
              {apiStatus === 'error' && 'API Offline'}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
};
