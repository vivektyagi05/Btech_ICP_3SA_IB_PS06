import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Radio, AlertCircle } from 'lucide-react';
import { useAuthStore } from '../store/authStore.js';

export function RegisterPage() {
  const { register } = useAuthStore();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError('Name must be at least 2 characters.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await register(name.trim(), email.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-md items-center px-4 py-10">
      <div className="w-full rounded-3xl border border-white/10 bg-[#15151F] p-6 sm:p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#1ED760] to-[#8B5CF6] text-[#0A0A0F]">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#F4F4F5]">Create your account</h1>
            <p className="text-xs text-[#A1A1AA]">Start listening in real-time sync across devices</p>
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
            <span className="text-[#A1A1AA]">Display Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ishaan"
              className="w-full rounded-xl border border-white/10 bg-[#0A0A0F] px-3.5 py-2.5 text-sm text-[#F4F4F5] focus:border-[#1ED760] focus:outline-none"
              required
            />
          </label>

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
            <span className="text-[#A1A1AA]">Password (min 6 characters)</span>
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
            {submitting ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#A1A1AA]">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[#1ED760] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
