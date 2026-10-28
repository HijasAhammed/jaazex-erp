import React, { useEffect, useState } from 'react';
import { TaxService } from '../services/tax.service';
import type { GstReview } from '../types/tax';

export const GstReviewNotice: React.FC<{ companyId: string; reloadKey?: string }> =
  ({ companyId, reloadKey }) => {
    const [review, setReview] = useState<GstReview | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
      const controller = new AbortController();
      setReview(null); setError(''); setLoading(true);
      void TaxService.getGstReview(controller.signal).then(response => {
        if (controller.signal.aborted) return;
        if (!response.success || !response.data || response.data.applicable !== true) {
          throw new Error('GST review is unavailable for this company.');
        }
        setReview(response.data);
      }).catch(err => {
        if (!controller.signal.aborted) {
          setError(err?.response?.data?.error?.message || 'GST review is unavailable. Check directly with a tax advisor.');
        }
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
      return () => controller.abort();
    }, [companyId, reloadKey]);

    return (
      <section aria-label="GST registration review" className="rounded-xl border border-slate-700 bg-slate-950/60 p-4 space-y-2 text-xs">
        <h4 className="font-semibold text-white">GST registration eligibility review</h4>
        {loading && <p role="status" className="text-slate-400">Checking finalized ERP invoices...</p>}
        {error && <p role="alert" className="text-amber-300">{error}</p>}
        {review && (
          <>
            <p className={review.alert ? 'font-semibold text-amber-300' : 'text-slate-300'}>
              {review.alert ? 'Review advised — early sales checkpoint reached' :
                review.isRegistered ? 'GST registration is enabled' : 'No automatic registration determination'}
            </p>
            <p className="text-slate-200">
              ERP-recorded net invoice sales: ₹{Number(review.recordedNetSales).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              {' '}({review.fiscalYearStart} to {review.fiscalYearEnd})
            </p>
            <p className="text-slate-400">{review.message}</p>
          </>
        )}
      </section>
    );
  };
