import React, { useEffect, useRef, useState } from 'react';
import { Bell, Info, X } from 'lucide-react';

/**
 * The preview does not yet have a tenant-scoped notification API.
 * Never display fabricated payments, tax deadlines, or stock alerts as live events.
 */
export const NotificationPanel: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onOutside = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [isOpen]);

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        aria-label="Open notifications"
        aria-expanded={isOpen}
        title="Notifications (not connected in beta)"
        onClick={() => setIsOpen(open => !open)}
        className="relative p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition focus:outline-none focus:ring-2 focus:ring-blue-500/40"
      >
        <Bell className="w-4 h-4" />
      </button>
      {isOpen && (
        <div role="dialog" aria-label="Notifications" className="absolute right-0 mt-2 w-80 sm:w-96 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl z-50 overflow-hidden">
          <div className="p-3.5 border-b border-slate-800 flex items-center justify-between">
            <span className="text-sm font-semibold text-white">Notifications</span>
            <button type="button" aria-label="Close notifications" onClick={() => setIsOpen(false)}
              className="text-slate-400 hover:text-slate-200 p-1"><X className="w-4 h-4" /></button>
          </div>
          <div className="p-5 flex items-start gap-3 text-slate-300">
            <Info className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-white">Live notifications not connected yet</p>
              <p className="text-xs mt-2 leading-relaxed">
                This beta does not provide verified real-time business alerts.
                Check the relevant invoices, payments, inventory and tax pages directly.
                Demo notifications have been removed to prevent misleading alerts.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
