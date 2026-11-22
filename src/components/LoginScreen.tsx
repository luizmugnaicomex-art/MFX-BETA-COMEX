import React, { useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CloudCheck,
  Eye,
  EyeOff,
  FileCheck2,
  Grid3x3,
  Lock,
  LogIn,
  Moon,
  ShieldCheck,
  Ship,
  Sun,
  User,
} from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../services/firebase';
import { useI18n } from '../i18n/I18nContext';
import { LANGUAGE_OPTIONS } from '../i18n/translations';

export const AUTHORIZED_MFX_USER = 'luiz.mugnai';
export const AUTHORIZED_MFX_PASS = 'MFX@2026*';

export function validateMfxCredentials(username: string, password: string): boolean {
  const cleanUser = username.trim().toLowerCase();
  const cleanPass = password.trim();
  return cleanUser === AUTHORIZED_MFX_USER && cleanPass === AUTHORIZED_MFX_PASS;
}

interface LoginScreenProps {
  onLoginSuccess: (username: string, email?: string) => void;
  isDark: boolean;
  onSetTheme: (dark: boolean) => void;
  firebaseReady: boolean;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLoginSuccess,
  isDark,
  onSetTheme,
  firebaseReady,
}) => {
  const { lang, setLang, tr } = useI18n();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (validateMfxCredentials(username, password)) {
      onLoginSuccess(
        AUTHORIZED_MFX_USER,
        auth.currentUser?.email || 'luizmugnai.comex@gmail.com'
      );
    } else {
      setErrorMsg(tr.auth.invalidCredentials);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setIsGoogleLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const email = cred.user?.email || '';
      onLoginSuccess(AUTHORIZED_MFX_USER, email);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr.auth.invalidCredentials);
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen mfx-ambient-canvas flex flex-col justify-between text-slate-900 dark:text-slate-100 p-4 sm:p-8">
      {/* Top Bar: Brand Wordmark + Language & Explicit Light/Dark Switcher */}
      <div className="w-full max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-cyan-500/20">
            <Ship className="w-5 h-5" />
          </div>
          <div>
            <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-white block">
              {tr.app.brand}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 block">
              MFX do Brasil · International Trade &amp; Siscomex Intelligence
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Explicit Light / Dark Theme Segmented Control */}
          <div
            role="group"
            aria-label={tr.app.themeGroupLabel}
            className="inline-flex items-center rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md p-1 shadow-xs"
          >
            <button
              type="button"
              onClick={() => onSetTheme(false)}
              aria-pressed={!isDark}
              title={tr.app.switchToLight}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                !isDark
                  ? 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>{tr.app.lightModeLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => onSetTheme(true)}
              aria-pressed={isDark}
              title={tr.app.switchToDark}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                isDark
                  ? 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>{tr.app.darkModeLabel}</span>
            </button>
          </div>

          {/* Language Switcher */}
          <div
            role="group"
            aria-label={tr.app.languageGroupLabel}
            className="inline-flex items-center rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md p-1 shadow-xs"
          >
            {LANGUAGE_OPTIONS.map((opt) => {
              const active = lang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLang(opt.code)}
                  aria-pressed={active}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Split Showcase & Login Card */}
      <div className="w-full max-w-4xl mx-auto my-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 rounded-3xl border border-slate-200/90 dark:border-slate-800/90 bg-white/90 dark:bg-slate-900/85 backdrop-blur-xl shadow-2xl shadow-slate-900/5 dark:shadow-black/50 overflow-hidden">
          {/* Left Architectural Feature Panel */}
          <div className="lg:col-span-5 p-7 sm:p-9 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white flex flex-col justify-between relative overflow-hidden">
            <div className="space-y-5 relative z-10">
              <div className="inline-flex items-center gap-2 text-cyan-300 text-xs font-semibold tracking-wide">
                <ShieldCheck className="w-4 h-4" />
                <span>{tr.auth.eyebrow}</span>
              </div>
              <h2 className="font-display text-2xl font-bold leading-snug tracking-tight text-white">
                Executive Command for Global Supply Chain &amp; Siscomex
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Unified operational intelligence connecting SAP MM/FI FUP workbooks, Drawback Atos Concessórios, Order Status Matrix, and Numerário cash flow.
              </p>

              <div className="pt-2 space-y-3.5 text-xs">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-cyan-300 shrink-0">
                    <Grid3x3 className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-semibold text-white">Order Status Matrix &amp; PEP Control</div>
                    <div className="text-slate-300 text-[11px]">
                      Live BL, PO, ETA date grouping &amp; NF (DOCNUM) tracking
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-emerald-300 shrink-0">
                    <FileCheck2 className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-semibold text-white">Drawback &amp; Atos Concessórios</div>
                    <div className="text-slate-300 text-[11px]">
                      BOM quality gates, technical loss margins &amp; real balance
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-indigo-300 shrink-0">
                    <BarChart3 className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-semibold text-white">12-Domain Comex Analytics</div>
                    <div className="text-slate-300 text-[11px]">
                      Executive charts for lead times, customs channels &amp; freight
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-6 mt-6 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-300 relative z-10">
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                <CloudCheck className="w-4 h-4" />
                <span>{tr.auth.firebaseConnectedBadge}</span>
              </span>
              <span className="font-mono text-slate-400">
                {firebaseReady ? 'Firestore Live' : 'Local Cache'}
              </span>
            </div>
          </div>

          {/* Right Sign-In Form */}
          <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center space-y-6">
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                {tr.auth.title}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {tr.auth.subtitle}
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="mfx-login-username"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  {tr.auth.usernameLabel}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="mfx-login-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={tr.auth.usernamePlaceholder}
                    className="w-full pl-10 pr-3.5 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="mfx-login-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  {tr.auth.passwordLabel}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="mfx-login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tr.auth.passwordPlaceholder}
                    className="w-full pl-10 pr-10 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/80 text-slate-900 dark:text-white placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-cyan-600/20 transition-all cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{tr.auth.signInBtn}</span>
              </button>
            </form>

            <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800">
              <button
                type="button"
                disabled={isGoogleLoading}
                onClick={handleGoogleSignIn}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/70 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                <CloudCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{tr.auth.googleLinkBtn}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="text-center text-xs text-slate-500 dark:text-slate-400">
        MFX Intelligent Comex Control &amp; Monitoring System · SAP MM/FI &amp; Siscomex Drawback Cloud
      </div>
    </div>
  );
};
