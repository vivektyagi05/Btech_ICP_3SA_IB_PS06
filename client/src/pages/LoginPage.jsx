import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Radio, AlertCircle } from 'lucide-react';
import { useAuthStore } from '../store/authStore.js';

export function LoginPage() {
  const { login } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail, demoPass) => {
    setEmail(demoEmail);
    setPassword(demoPass);
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-md items-center px-4 py-10">
      <div className="w-full rounded-3xl border border-white/10 bg-[#15151F] p-6 sm:p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#1ED760] to-[#8B5CF6] text-[#0A0A0F]">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#F4F4F5]">Welcome back</h1>
            <p className="text-xs text-[#A1A1AA]">Sign in to join or host synced listening rooms</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1.5 text-xs">
            <span className="text-[#A1A1AA]">Email address</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-white/10 bg-[#0A0A0F] px-3.5 py-2.5 text-sm text-[#F4F4F5] focus:border-[#1ED760] focus:outline-none"
              required
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <span className="text-[#A1A1AA]">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-white/10 bg-[#0A0A0F] px-3.5 py-2.5 text-sm text-[#F4F4F5] focus:border-[#1ED760] focus:outline-none"
              required
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-[#1ED760] py-2.5 text-sm font-bold text-[#0A0A0F] hover:brightness-110 disabled:opacity-50 transition cursor-pointer"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-5 border-t border-white/10 pt-4">
          <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] mb-2">
            Quick Demo Accounts
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fillDemo('ishaan@demo.com', 'Demo@123')}
              className="rounded-xl border border-white/10 bg-[#0A0A0F] px-2.5 py-1.5 text-[11px] text-[#F4F4F5] hover:border-[#1ED760]/50 cursor-pointer"
            >
              Ishaan (Host)
            </button>
            <button
              type="button"
              onClick={() => fillDemo('tanya@demo.com', 'Demo@123')}
              className="rounded-xl border border-white/10 bg-[#0A0A0F] px-2.5 py-1.5 text-[11px] text-[#F4F4F5] hover:border-[#8B5CF6]/50 cursor-pointer"
            >
              Tanya (DJ)
            </button>
            <button
              type="button"
              onClick={() => fillDemo('dev@demo.com', 'Demo@123')}
              className="rounded-xl border border-white/10 bg-[#0A0A0F] px-2.5 py-1.5 text-[11px] text-[#F4F4F5] hover:border-white/30 cursor-pointer"
            >
              Dev (Listener)
            </button>
            <button
              type="button"
              onClick={() => fillDemo('admin@demo.com', 'Admin@123')}
              className="rounded-xl border border-white/10 bg-[#0A0A0F] px-2.5 py-1.5 text-[11px] text-[#F4F4F5] hover:border-amber-400/50 cursor-pointer"
            >
              Admin
            </button>
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-[#A1A1AA]">
          New to PulseJam?{' '}
          <Link to="/register" className="font-semibold text-[#1ED760] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
