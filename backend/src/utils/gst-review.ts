import { Decimal } from '@prisma/client/runtime/library';

/**
 * Internal product reminder, NOT an Indian GST legal-registration threshold.
 * The review checkpoint deliberately triggers well before most ordinary
 * turnover-based thresholds, but compulsory registration can apply earlier.
 */
export const GST_REVIEW_CHECKPOINT = new Decimal('800000');

export function indianFinancialYear(now: Date): {
  fiscalYearStart: string;
  fiscalYearEnd: string;
  startAt: Date;
  endExclusive: Date;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit'
  }).formatToParts(now);
  const year = Number(parts.find(part => part.type === 'year')?.value);
  const month = Number(parts.find(part => part.type === 'month')?.value);
  const startYear = month >= 4 ? year : year - 1;
  return {
    fiscalYearStart: `${startYear}-04-01`,
    fiscalYearEnd: `${startYear + 1}-03-31`,
    startAt: new Date(Date.UTC(startYear, 2, 31, 18, 30)),
    endExclusive: new Date(Date.UTC(startYear + 1, 2, 31, 18, 30)),
  };
}

export function gstReviewAdvice(input: {
  country: string;
  registered: boolean;
  recordedNetSales: Decimal | string | number;
  fiscalYearStart: string;
  fiscalYearEnd: string;
}) {
  const recorded = new Decimal(input.recordedNetSales);
  const validRecorded = recorded.isFinite() && recorded.gte(0) ? recorded : new Decimal(0);
  const applicable = input.country === 'INDIA';
  const alert = applicable && !input.registered && validRecorded.gte(GST_REVIEW_CHECKPOINT);
  const reminder = 'This is not an official GST registration threshold or legal eligibility determination. Sales entered outside Jaazex ERP, turnover across the PAN, business type, state, exempt supplies and mandatory-registration exceptions must also be considered.';
  return {
    applicable,
    alert,
    isRegistered: input.registered,
    recordedNetSales: validRecorded.toFixed(2),
    checkpoint: GST_REVIEW_CHECKPOINT.toFixed(2),
    fiscalYearStart: input.fiscalYearStart,
    fiscalYearEnd: input.fiscalYearEnd,
    message: !applicable
      ? 'This Indian GST turnover review does not apply to this company.'
      : input.registered
      ? `GST is marked as registered in company settings. Recorded in-app sales are shown for reference. ${reminder}`
      : alert
      ? `Review GST registration eligibility now. Finalized in-app sales have reached the Jaazex early review checkpoint of INR 8,00,000. No GST registration or tax collection has been enabled automatically. ${reminder}`
      : `GST registration may be required before this early review checkpoint. Check your obligations with a tax professional even if recorded in-app sales are lower. ${reminder}`,
  };
}
