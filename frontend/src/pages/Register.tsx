import React, { useState } from 'react';
import { useNavigate, useLocation, Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { INDIAN_STATES } from '../utils/indian-states';
import {
  Building2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  Shield,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';

export const Register: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { register, isAuthenticated, isLoading: authLoading } = useAuth();

  const initialCode = (location.state as { code?: string })?.code || '';

  const [companyName, setCompanyName] = useState('');
  const [country, setCountry] = useState<'INDIA' | 'UAE'>('INDIA');
  const [companyState, setCompanyState] = useState('');
  const [gstRegistered, setGstRegistered] = useState(false);
  const [gstin, setGstin] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [activationCode, setActivationCode] = useState(initialCode);
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [generatedCompanyId, setGeneratedCompanyId] = useState<string | null>(null);

  if (!authLoading && isAuthenticated && !generatedCompanyId) {
    return <Navigate to="/workspace" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    // Validation
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }

    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
      setErrorMessage(
        'Password must contain at least one uppercase letter, one lowercase letter, and one number.'
      );
      return;
    }

    const codeClean = activationCode.trim().toUpperCase();
    if (!/^JZX-ERP-(?:[A-Z0-9]{4,5}-[A-Z0-9]{4}|(?:[0-9A-F]{8}-){3}[0-9A-F]{8})$/.test(codeClean)) {
      setErrorMessage('Activation code is unavailable.');
      return;
    }

    if (country === 'INDIA' && !companyState) {
      setErrorMessage('Select the state where your Indian business is registered.');
      return;
    }
    if (country === 'INDIA' && gstRegistered && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z1-9][A-Z0-9]Z[A-Z0-9]$/.test(gstin.trim().toUpperCase())) {
      setErrorMessage('Enter a valid GSTIN or select Not registered for GST.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await register({
        companyName: companyName.trim(),
        country,
        state: country === 'INDIA' ? companyState : undefined,
        gstRegistered: country === 'INDIA' && gstRegistered,
        gstin: country === 'INDIA' && gstRegistered ? gstin.trim().toUpperCase() : undefined,
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        activationCode: codeClean,
      });

      setGeneratedCompanyId(result.companyCode);
    } catch (err: unknown) {
      const axiosError = err as {
        response?: { data?: { error?: { message?: string; details?: unknown } } };
      };
      const message =
        axiosError.response?.data?.error?.message ||
        'Company registration failed. Please review the details.';
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // SUCCESS SCREEN
  if (generatedCompanyId) {
    return (
      <div className="min-h-[85vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-950">
        <div className="max-w-md w-full bg-slate-900 border border-emerald-500/30 rounded-2xl p-8 shadow-2xl text-center space-y-6">
          <div className="mx-auto w-16 h-16 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div>
            <h2 className="text-2xl font-bold text-white">Company Successfully Onboarded!</h2>
            <p className="text-sm text-slate-400 mt-1">
              Your tenant organization and administrator credentials have been provisioned.
            </p>
          </div>

          {/* Highlighted Company ID Box */}
          <div className="bg-slate-800/80 border border-blue-500/30 rounded-xl p-5 space-y-2">
            <p className="text-xs uppercase tracking-wider font-semibold text-blue-400">
              Your Jaazex Company ID
            </p>
            <div className="text-3xl font-mono font-bold tracking-wider text-white select-all">
              {generatedCompanyId}
            </div>
            <div className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded p-2 mt-2">
              ⚠️ Note: This <strong>Company ID</strong> is your permanent organization identifier.
              It is <strong>NOT</strong> your password. Please record it for administrative records.
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/workspace')}
            className="w-full py-3 px-4 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-medium text-sm hover:from-blue-500 hover:to-indigo-500 transition flex items-center justify-center space-x-2 shadow-lg shadow-blue-500/25"
          >
            <span>Proceed to Authenticated Workspace</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // REGISTRATION FORM
  return (
    <div className="min-h-[85vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-950">
      <div className="max-w-lg w-full space-y-8 bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
        <div className="text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center font-bold text-2xl text-white shadow-lg shadow-blue-500/25">
            <Building2 className="w-7 h-7" />
          </div>
          <h2 className="mt-4 text-2xl font-bold tracking-tight text-white">
            Onboard Your Organization
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Create a multi-tenant company account for India or UAE
          </p>
        </div>

        {errorMessage && (
          <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-4 flex items-start space-x-3 text-rose-300 text-sm">
            <AlertCircle className="w-5 h-5 flex-shrink-0 text-rose-400 mt-0.5" />
            <div>
              <p className="font-medium">Registration Error</p>
              <p className="text-xs text-rose-300/80 mt-0.5">{errorMessage}</p>
            </div>
          </div>
        )}

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          {/* Company Details */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
              Company / Legal Entity Name
            </label>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. Jaazex Logistics Pvt Ltd"
              className="w-full px-4 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              disabled={isSubmitting}
            />
          </div>

          {/* Country Selection */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
              Operating Country &amp; Currency
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setCountry('INDIA')}
                className={`py-2.5 px-3 rounded-lg border text-sm font-medium transition flex items-center justify-center space-x-2 ${
                  country === 'INDIA'
                    ? 'bg-blue-600/20 border-blue-500 text-blue-300 ring-1 ring-blue-500'
                    : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                <span>🇮🇳 India (INR / GST)</span>
              </button>
              <button
                type="button"
                onClick={() => setCountry('UAE')}
                className={`py-2.5 px-3 rounded-lg border text-sm font-medium transition flex items-center justify-center space-x-2 ${
                  country === 'UAE'
                    ? 'bg-blue-600/20 border-blue-500 text-blue-300 ring-1 ring-blue-500'
                    : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                <span>🇦🇪 UAE (AED / VAT)</span>
              </button>
            </div>
          </div>

          {country === 'INDIA' && (
            <div className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/60 p-4">
              <label className="block text-xs font-semibold text-slate-300">
                Business state / Union Territory *
                <select required value={companyState} disabled={isSubmitting}
                  onChange={e => setCompanyState(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white">
                  <option value="">Select business state</option>
                  {INDIAN_STATES.map(state => <option key={state} value={state}>{state}</option>)}
                </select>
              </label>
              <label className="flex items-start gap-2 text-xs text-slate-200">
                <input type="checkbox" checked={gstRegistered} disabled={isSubmitting}
                  onChange={e => { setGstRegistered(e.target.checked); if (!e.target.checked) setGstin(''); }}
                  className="mt-0.5" />
                <span>My business is registered for Indian GST and has a GSTIN</span>
              </label>
              {gstRegistered ? (
                <label className="block text-xs text-slate-300">Business GSTIN *
                  <input required maxLength={15} value={gstin} disabled={isSubmitting}
                    onChange={e => setGstin(e.target.value.toUpperCase())}
                    className="mt-1 w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                    placeholder="32ABCDE1234F1Z5" />
                </label>
              ) : (
                <p className="text-xs text-amber-300">Unregistered business: Jaazex ERP will generate ordinary commercial invoices without collecting GST. You can add your GSTIN later in Company Settings.</p>
              )}
              <p className="text-[11px] text-slate-400">GST registration rules also depend on turnover, business activities and statutory exceptions; confirm eligibility with an accountant.</p>
            </div>
          )}

          {/* Admin Name */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
              Administrator Full Name
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Rajesh Sharma"
              className="w-full px-4 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              disabled={isSubmitting}
            />
          </div>

          {/* Admin Email */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
              Administrator Work Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@yourcompany.com"
              className="w-full px-4 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              disabled={isSubmitting}
            />
          </div>

          {/* Password & Confirm Password */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars"
                  className="w-full px-4 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm pr-10"
                  disabled={isSubmitting}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
                Confirm Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full px-4 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                disabled={isSubmitting}
              />
            </div>
          </div>

          {/* Activation Code */}
          <div className="pt-1">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
                Activation Code
              </label>
              <Link
                to="/activate"
                className="text-xs text-blue-400 hover:text-blue-300 transition"
              >
                Verify code first?
              </Link>
            </div>
            <div className="relative">
              <input
                type="text"
                required
                value={activationCode}
                onChange={(e) => setActivationCode(e.target.value.toUpperCase())}
                placeholder="Paste your complete activation code"
                className="w-full px-4 py-2.5 rounded-lg bg-slate-800 border border-indigo-500/40 text-white font-mono placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm tracking-wider uppercase pr-10"
                disabled={isSubmitting}
              />
              <KeyRound className="w-4 h-4 text-indigo-400 absolute right-3 top-3" />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Onboarding code provided with your Jaazex ERP subscription license.
            </p>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 px-4 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-medium text-sm hover:from-blue-500 hover:to-indigo-500 focus:outline-none focus:ring-2 focus:ring-blue-500 transition flex items-center justify-center space-x-2 shadow-lg shadow-blue-600/30 disabled:opacity-50 mt-4"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Provisioning organization...</span>
              </>
            ) : (
              <>
                <Shield className="w-4 h-4" />
                <span>Complete Company Onboarding</span>
              </>
            )}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-800 text-center text-xs text-slate-400">
          Already registered?{' '}
          <Link to="/login" className="text-blue-400 hover:text-blue-300 font-medium underline underline-offset-2">
            Sign in to your account
          </Link>
        </div>
      </div>
    </div>
  );
};

