import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggleButton } from '../context/ThemeContext';
import { LanguageSelector } from './LanguageSelector';
import {
  Stethoscope,
  ArrowRight,
  AlertCircle,
  Loader2,
  Mail,
  Lock,
  User
} from 'lucide-react';
import {
  motion,
  useReducedMotion,
  getGlassWindowVariants,
  getPageStaggerVariants,
  GlassCard,
  GlassFilterTabs,
  LiveBadge
} from '../lib/motion';

export const AuthView: React.FC = () => {
  const { login, register } = useAuth();
  const reduced = useReducedMotion();

  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('demo@clinicalos.med');
  const [password, setPassword] = useState('Demo@1234');
  const [isLoading, setIsLoading] = useState(false);
  const [activeAction, setActiveAction] = useState<
    'email' | 'doctor-demo' | 'receptionist-demo' | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  const getDerivedName = (rawEmail: string) => {
    const prefix = rawEmail.split('@')[0] || 'User';
    const cleanWords = prefix
      .replace(/[._-]+/g, ' ')
      .split(' ')
      .filter(Boolean)
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    return cleanWords || 'Clinic User';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (!password || password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setIsLoading(true);
    setActiveAction('email');
    setError(null);

    try {
      if (mode === 'register') {
        const cleanName = name.trim() || `Dr. ${getDerivedName(cleanEmail)}`;
        await register({
          name: cleanName,
          email: cleanEmail,
          password
        });
      } else {
        await login(cleanEmail, password);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Authentication failed';
      setError(msg);
    } finally {
      setIsLoading(false);
      setActiveAction(null);
    }
  };

  const handleQuickDemo = async (role: 'doctor' | 'receptionist') => {
    setIsLoading(true);
    setActiveAction(role === 'doctor' ? 'doctor-demo' : 'receptionist-demo');
    setError(null);
    try {
      const targetEmail =
        role === 'doctor' ? 'demo@clinicalos.med' : 'receptionist@clinicalos.med';
      await login(targetEmail, 'Demo@1234');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to sign in';
      setError(msg);
    } finally {
      setIsLoading(false);
      setActiveAction(null);
    }
  };

  const windowVariants = getGlassWindowVariants(reduced);
  const pageStaggerVariants = getPageStaggerVariants(reduced);

  return (
    <div className="min-h-screen glass-app-bg flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-hidden select-none">
      {/* Theme-aware overlay (dark in dark mode, transparent in light mode) */}
      <div className="glass-app-overlay fixed inset-0 pointer-events-none z-0" aria-hidden="true" />

      {/* Theme Toggle & Language Switcher */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20 flex items-center gap-2">
        <ThemeToggleButton variant="topbar" />
        <LanguageSelector />
      </div>

      {/* Section 4: Login page: same blurred background, single glass card entering with the 3.1 animation */}
      <motion.div
        variants={windowVariants}
        initial="hidden"
        animate="visible"
        className="w-full max-w-md relative z-10"
      >
        <motion.div
          variants={pageStaggerVariants}
          initial="hidden"
          animate="visible"
          className="space-y-5"
        >
          {/* Brand Header */}
          <div className="text-center">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#3B82F6] border border-white/25 shadow-[0_10px_28px_rgba(59,130,246,0.45)] mb-3">
              <Stethoscope className="w-6 h-6 text-white" />
            </div>
            <div className="flex items-center justify-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-slate-100">MiuHealth</h1>
              <LiveBadge label="CLINICAL OS" showGreenOrb />
            </div>
            <p className="text-xs text-slate-300 mt-1">
              {mode === 'signin'
                ? 'Sign in with your clinic credentials to continue'
                : 'Create a new verified practitioner account'}
            </p>
          </div>

          {/* Single Glass Card entering with 3.1 animation */}
          <GlassCard className="p-6 sm:p-7">
            <div className="flex justify-center mb-5">
              <GlassFilterTabs
                layoutGroupId="auth-mode"
                activeTab={mode}
                onChange={nextMode => {
                  setMode(nextMode);
                  setError(null);
                }}
                tabs={[
                  { id: 'signin', label: 'Sign In' },
                  { id: 'register', label: 'Create Account' }
                ]}
              />
            </div>

            {error && (
              <div className="mb-4 p-3 bg-red-500/20 border border-red-400/30 rounded-xl flex items-start gap-2.5 text-red-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="Dr. Aditi Sharma"
                      disabled={isLoading}
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-900/70 border border-slate-600 rounded-xl text-slate-100 text-sm placeholder:text-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 transition-all"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    disabled={isLoading}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-900/70 border border-slate-600 rounded-xl text-slate-100 text-sm placeholder:text-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••"
                    disabled={isLoading}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-900/70 border border-slate-600 rounded-xl text-slate-100 text-sm placeholder:text-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30 transition-all"
                  />
                </div>
              </div>

              <motion.button
                type="submit"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#3B82F6] hover:brightness-110 text-white font-semibold text-sm rounded-xl shadow-[0_8px_24px_rgba(59,130,246,0.45)] transition-all cursor-pointer disabled:opacity-60"
              >
                {isLoading && activeAction === 'email' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{mode === 'signin' ? 'Signing in...' : 'Creating account...'}</span>
                  </>
                ) : (
                  <>
                    <span>{mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </motion.button>
            </form>

            {/* Compact Quick Demo Buttons */}
            <div className="mt-5 pt-4 border-t border-white/10">
              <span className="block text-[11px] text-slate-400 text-center mb-2.5">
                Quick Demo Access
              </span>
              <div className="grid grid-cols-2 gap-2">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => handleQuickDemo('doctor')}
                  disabled={isLoading}
                  className="px-3 py-2 bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 rounded-xl text-xs font-semibold text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isLoading && activeAction === 'doctor-demo' ? 'Loading...' : 'Doctor Demo'}
                </motion.button>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => handleQuickDemo('receptionist')}
                  disabled={isLoading}
                  className="px-3 py-2 bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 rounded-xl text-xs font-semibold text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isLoading && activeAction === 'receptionist-demo'
                    ? 'Loading...'
                    : 'Receptionist Demo'}
                </motion.button>
              </div>
            </div>
          </GlassCard>
        </motion.div>
      </motion.div>
    </div>
  );
};
