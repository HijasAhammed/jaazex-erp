import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, AlertTriangle, Info, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { TaxService } from '../../services/tax.service';
import type { GstReview } from '../../types/tax';

/**
 * Only a verified, tenant-scoped GST review advisory is shown.
 * Payment, stock and statutory-deadline notifications remain unimplemented.
 */
export const NotificationPanel: React.FC = () => {
  const { company, user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [reviewData, setReviewData] = useState<{ scope: string; value: GstReview } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const scope = company && user ? `${company.id}:${user.id}` : '';
  const eligible = company?.country === 'INDIA' &&
    (user?.role === 'SUPER_ADMIN' || user?.permissions?.includes('settings.manage') === true);
  const review = eligible && reviewData?.scope === scope ? reviewData.value : null;

  useEffect(() => {
    if (!eligible || !scope) {
      setReviewData(null); setError(''); setLoading(false);
      return;
    }
    const controller = new AbortController();
    setReviewData(null); setError(''); setLoading(true);
    void TaxService.getGstReview(controller.signal).then(response => {
      if (controller.signal.aborted) return;
      if (!response.success || !response.data || !response.data.applicable) {
        throw new Error('GST review data unavailable.');
      }
      setReviewData({ scope, value: response.data });
    }).catch(err => {
      if (controller.signal.aborted) return;
      setError(err?.response?.data?.error?.message || 'Cannot check GST review status right now.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [scope, eligible, isOpen]);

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
        title={review?.alert ? 'GST registration review advised' : 'Notifications'}
        onClick={() => setIsOpen(open => !open)}
        className="relative p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition focus:outline-none focus:ring-2 focus:ring-blue-500/40"
      >
        <Bell className="w-4 h-4" />
        {review?.alert && <span aria-label="GST review alert" className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-amber-400" />}
      </button>
      {isOpen && (
        <div role="dialog" aria-label="Notifications"
          className="absolute right-0 mt-2 w-80 sm:w-96 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl z-50 overflow-hidden">
          <div className="p-3.5 border-b border-slate-800 flex items-center justify-between">
            <span className="text-sm font-semibold text-white">Business alerts</span>
            <button type="button" aria-label="Close notifications" onClick={() => setIsOpen(false)}
              className="text-slate-400 hover:text-slate-200 p-1"><X className="w-4 h-4" /></button>
          </div>
          <div className="p-5 flex items-start gap-3 text-slate-300">
            {review?.alert ? <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" /> :
              <Info className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />}
            <div className="space-y-2">
              <p className="text-sm font-semibold text-white">
                {review?.alert ? 'GST registration review advised' : 'Verified beta alerts'}
              </p>
              {loading && <p role="status" className="text-xs">Checking company sales...</p>}
              {error && <p role="alert" className="text-xs text-amber-300">{error}</p>}
              {review?.alert && (
                <>
                  <p className="text-xs text-amber-200">
                    Recorded finalized sales this financial year have reached the ERP's early review checkpoint.
                  </p>
                  <p className="text-xs leading-relaxed">{review.message}</p>
                  <Link to="/settings" onClick={() => setIsOpen(false)}
                    className="text-xs text-blue-300 underline">Review company tax settings</Link>
                </>
              )}
              {!review?.alert && !loading && !error && (
                <p className="text-xs leading-relaxed">
                  No sales-checkpoint alert from this ERP at present. GST registration may still be required
                  under other rules. Live payment, stock and tax-deadline notifications are not connected.
                </p>
              )}
              {review?.alert && <p className="text-[11px] text-slate-400">
                This is an early advisory, not an official GST threshold or a tax filing notice.
              </p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
