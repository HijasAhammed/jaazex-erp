import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Navbar } from '../Navbar';
import { Footer } from '../Footer';

export const PublicLayout: React.FC = () => {
  const [apiStatus] = useState<'healthy' | 'degraded' | 'loading' | 'error'>('healthy');

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 font-sans selection:bg-blue-600 selection:text-white">
      <Navbar apiStatus={apiStatus} />
      <main className="flex-1 flex flex-col">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
};

