import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AuthService } from '../services/auth.service';
import {
  KeyRound,
  CheckCircle2,
  XCircle,
  Loader2,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

export const Activate: React.FC = () => {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [checkStatus, setCheckStatus] = useState<
    'idle' | 'valid' | 'invalid'
  >('idle');
  const [statusMessage, setStatusMessage] = useState<string>('');

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();

    if (!/^JZX-ERP-(?:[A-Z0-9]{4,5}-[A-Z0-9]{4}|(?:[0-9A-F]{8}-){3}[0-9A-F]{8})$/.test(cleanCode)) {
      setCheckStatus('invalid');
      setStatusMessage('Activation code is unavailable.');
      return;
    }

    setIsChecking(true);
    setCheckStatus('idle');

    try {
      const res = await AuthService.verifyActivationCode(cleanCode);
      if (res.valid) {
        setCheckStatus('valid');
        setStatusMessage(res.message || 'Activation code is valid and available for registration.');
      } else {
        setCheckStatus('invalid');
        setStatusMessage(res.message || 'Invalid activation code.');
      }
    } catch {
      setCheckStatus('invalid');
      setStatusMessage('Activation code is unavailable. Please check the code or contact support.');
    } finally {
      setIsChecking(false);
    }
  };

  const proceedToRegistration = () => {
    navigate('/register', { state: { code: code.trim().toUpperCase() } });
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-950">
      <div className="max-w-md w-full space-y-6 bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
        <div className="text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-tr from-indigo-600 to-blue-500 flex items-center justify-center font-bold text-2xl text-white shadow-lg shadow-indigo-500/25">
            <KeyRound className="w-7 h-7" />
          </div>
          <h2 className="mt-4 text-2xl font-bold tracking-tight text-white">
            License &amp; Activation Check
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Validate your onboarding activation code before registering
          </p>
        </div>

        {/* Status Feedback Banners */}
        {checkStatus === 'valid' && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-4 space-y-3 text-emerald-300 text-sm">
            <div className="flex items-start space-x-3">
              <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-400 mt-0.5" />
              <div>
                <p className="font-semibold text-emerald-200">Valid Activation Code</p>
                <p className="text-xs text-emerald-300/80 mt-0.5">{statusMessage}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={proceedToRegistration}
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs transition flex items-center justify-center space-x-2 shadow-md shadow-emerald-600/30"
            >
              <span>Continue with this Code</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {checkStatus === 'invalid' && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 flex items-start space-x-3 text-rose-300 text-sm">
            <XCircle className="w-5 h-5 flex-shrink-0 text-rose-400 mt-0.5" />
            <div>
              <p className="font-semibold text-rose-200">Invalid Activation Code</p>
              <p className="text-xs text-rose-300/80 mt-0.5">{statusMessage}</p>
            </div>
          </div>
        )}

        {/* Verification Form */}
        <form className="space-y-4" onSubmit={handleVerify}>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
              Activation Code
            </label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Paste your complete activation code"
              className="w-full px-4 py-3 rounded-lg bg-slate-800 border border-slate-700 text-white font-mono placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-center tracking-widest text-base uppercase"
              disabled={isChecking}
            />
            <p className="text-center text-xs text-slate-400 mt-2">
              Enter the code provided by your platform administrator.
            </p>
          </div>

          <button
            type="submit"
            disabled={isChecking || !code.trim()}
            className="w-full py-3 px-4 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white font-medium text-sm hover:from-indigo-500 hover:to-blue-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition flex items-center justify-center space-x-2 shadow-lg shadow-indigo-600/30 disabled:opacity-50"
          >
            {isChecking ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying code status...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify Activation Code</span>
              </>
            )}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <Link to="/login" className="text-slate-400 hover:text-white transition">
            ← Back to Login
          </Link>
          <Link to="/register" className="text-blue-400 hover:text-blue-300 font-medium underline underline-offset-2">
            Go to Onboarding →
          </Link>
        </div>
      </div>
    </div>
  );
};

