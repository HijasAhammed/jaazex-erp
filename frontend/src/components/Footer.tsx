import React from 'react';
import { Shield } from 'lucide-react';

export const Footer: React.FC = () => {
  return (
    <footer className="bg-slate-900 border-t border-slate-800 text-slate-400 py-6 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between text-xs space-y-4 md:space-y-0">
        <div className="flex items-center space-x-2">
          <Shield className="w-4 h-4 text-blue-400" />
          <span>&copy; {new Date().getFullYear()} Jaazex Technologies. All rights reserved. Commercial Multi-Tenant ERP.</span>
        </div>
        <div className="flex items-center space-x-6 text-slate-400">
          <span>Target Markets: India &amp; UAE</span>
          <span>&bull;</span>
          <span>Enterprise Logical Partitioning</span>
          <span>&bull;</span>
          <span className="text-slate-300 font-mono">v1.0.0-foundation</span>
        </div>
      </div>
    </footer>
  );
};

