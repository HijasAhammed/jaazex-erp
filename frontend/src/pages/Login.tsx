import React, { useState } from 'react';
import { useNavigate, useLocation, Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ShieldCheck, Eye, EyeOff, Loader2, AlertCircle, Info } from 'lucide-react';

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated, user, isLoading: authLoading } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showForgotNotice, setShowForgotNotice] = useState(false);

  // If already authenticated, redirect to workspace or super-admin
  if (!authLoading && isAuthenticated) {
    const defaultRoute = user?.role === 'SUPER_ADMIN' ? '/super-admin' : '/workspace';
    const from = (location.state as { from?: { pathname: string } })?.from?.pathname || defaultRoute;
    return <Navigate to={from} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage('Please enter both email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const loggedInUser = await login({ email: email.trim(), password });
      const defaultRoute = loggedInUser?.role === 'SUPER_ADMIN' ? '/super-admin' : '/workspace';
      const from = (location.state as { from?: { pathname: string } })?.from?.pathname || defaultRoute;
      navigate(from, { replace: true });
    } catch (err: unknown) {
      const axiosError = err as { response?: { data?: { error?: { message?: string } } } };
      const message =
        axiosError.response?.data?.error?.message ||
        'Authentication failed. Please verify your email and password.';
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-950">
      <div className="max-w-md w-full space-y-8 bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
        {/* Brand Header */}
        <div className="text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center font-bold text-2xl text-white shadow-lg shadow-blue-500/25">
            J
          </div>
          <h2 className="mt-4 text-2xl font-bold tracking-tight text-white">
            Jaazex <span className="text-blue-400">ERP</span>
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Sign in to access your company workspace
          </p>
        </div>

        {new URLSearchParams(location.search).get('reason') === 'session-expired' && (
          <div role="status" className="rounded-lg bg-blue-500/10 border border-blue-500/30 p-4 text-blue-200 text-sm">
            Your session has expired. Please sign in again to continue.
          </div>
        )}
        {/* Error Alert */}
        {errorMessage && (
          <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-4 flex items-start space-x-3 text-rose-300 text-sm">
            <AlertCircle className="w-5 h-5 flex-shrink-0 text-rose-400 mt-0.5" />
            <div>
              <p className="font-medium">Authentication Failed</p>
              <p className="text-xs text-rose-300/80 mt-0.5">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Forgot Password Notice */}
        {showForgotNotice && (
          <div className="rounded-lg bg-blue-500/10 border border-blue-500/30 p-4 flex items-start space-x-3 text-blue-300 text-sm">
            <Info className="w-5 h-5 flex-shrink-0 text-blue-400 mt-0.5" />
            <div>
              <p className="font-medium">Password Recovery</p>
              <p className="text-xs text-blue-300/80 mt-0.5">
                Self-service password recovery is managed by your company administrator or security officer in Phase 2.
              </p>
            </div>
          </div>
        )}

        {/* Login Form */}
        <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
              Work Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@company.com"
              className="w-full px-4 py-3 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm transition"
              disabled={isSubmitting}
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
                Password
              </label>
              <button
                type="button"
                onClick={() => setShowForgotNotice(!showForgotNotice)}
                className="text-xs text-blue-400 hover:text-blue-300 transition"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-4 py-3 rounded-lg bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm pr-11 transition"
                disabled={isSubmitting}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 px-4 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-medium text-sm hover:from-blue-500 hover:to-indigo-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-slate-900 transition flex items-center justify-center space-x-2 shadow-lg shadow-blue-600/30 disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying credentials...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Sign In to Jaazex ERP</span>
              </>
            )}
          </button>
        </form>

        {/* Footer Navigation */}
        <div className="pt-4 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-2">
          <span>New organization?</span>
          <div className="flex items-center space-x-3">
            <Link to="/activate" className="text-indigo-400 hover:text-indigo-300 underline underline-offset-2">
              Verify Code
            </Link>
            <span className="text-slate-600">•</span>
            <Link to="/register" className="text-blue-400 hover:text-blue-300 font-medium underline underline-offset-2">
              Onboard Company
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

