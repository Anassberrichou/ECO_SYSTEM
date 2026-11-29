import React, { useState } from 'react';
import {
  Truck,
  Lock,
  User,
  ShieldCheck,
  Eye,
  EyeOff,
  Sparkles,
  Headphones,
  Crown,
  ArrowRight,
  AlertCircle,
  Zap
} from 'lucide-react';
import { login } from '../api';

export function LoginPage({ onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Veuillez saisir votre nom d\'utilisateur et mot de passe.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await login(username.trim(), password);
      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        setError(res.message || 'Identifiants incorrects. Veuillez réessayer.');
      }
    } catch (err) {
      console.error('Login error:', err);
      setError('Erreur de connexion au serveur. Vérifiez que le serveur est démarré.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickFill = (user, pass) => {
    setUsername(user);
    setPassword(pass);
    setError('');
  };

  return (
    <div className="min-h-screen bg-[#060a14] flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-hidden font-sans">
      {/* Background Decorative Elements */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {/* Animated gradient orbs */}
        <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-rose-600/8 rounded-full blur-[120px] animate-float" />
        <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-violet-600/6 rounded-full blur-[100px] animate-float" style={{ animationDelay: '1s' }} />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-amber-500/4 rounded-full blur-[150px] animate-float" style={{ animationDelay: '2s' }} />

        {/* Grid pattern */}
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage: 'linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)',
            backgroundSize: '60px 60px'
          }}
        />
      </div>

      {/* Main Card */}
      <div className="w-full max-w-md relative z-10 animate-fade-in-up">
        {/* Header Branding */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-rose-500 via-rose-600 to-amber-500 text-white shadow-2xl shadow-rose-500/30 mb-5 ring-4 ring-rose-500/10 animate-float">
            <Truck className="w-9 h-9" />
          </div>
          <div className="flex items-center justify-center gap-2.5 mb-3">
            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
              ECO_<span className="text-gradient-brand">SYSTEM</span>
            </h1>
            <span className="px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.15em] bg-gradient-to-r from-rose-500/20 to-amber-500/20 text-rose-400 rounded-lg border border-rose-500/20">
              PRO
            </span>
          </div>
          <p className="text-slate-400 text-sm font-medium">
            Plateforme E-Commerce COD Maroc
          </p>
        </div>

        {/* Login Box */}
        <div className="bg-slate-900/60 backdrop-blur-2xl border border-slate-700/50 rounded-2xl p-6 sm:p-8 shadow-2xl shadow-black/40 relative overflow-hidden">
          {/* Subtle top gradient line */}
          <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-rose-500/40 to-transparent" />

          <div className="mb-6">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              Connexion Sécurisée
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Accédez à votre espace de travail professionnel.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-2.5 text-rose-300 text-xs font-medium animate-shake">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Username Input */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider">
                Nom d'utilisateur
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ex: admin ou fatima"
                  className="w-full pl-10 pr-4 py-3 bg-slate-950/50 border border-slate-700/60 rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:border-rose-500/50 focus:ring-2 focus:ring-rose-500/15 transition-all font-medium"
                  required
                  autoFocus
                />
              </div>
            </div>

            {/* Password Input */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider">
                Mot de passe
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-11 py-3 bg-slate-950/50 border border-slate-700/60 rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:border-rose-500/50 focus:ring-2 focus:ring-rose-500/15 transition-all font-medium"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 cursor-pointer transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3.5 px-4 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-rose-600 via-rose-500 to-amber-500 hover:from-rose-500 hover:to-amber-400 focus:outline-none focus:ring-2 focus:ring-rose-500/25 shadow-lg shadow-rose-600/25 transition-all active-scale disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer animate-gradient-shift"
              style={{ backgroundSize: '200% 200%' }}
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Connexion en cours...</span>
                </>
              ) : (
                <>
                  <span>Se Connecter</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Quick Login Chips */}
          <div className="mt-6 pt-5 border-t border-slate-700/50">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                Accès Rapides
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                { user: 'admin', pass: 'admin123', label: '👑 Admin', color: 'amber', icon: Crown },
                { user: 'fatima', pass: 'agent123', label: '🎧 Agent Fatima', color: 'emerald', icon: Headphones },
                { user: 'yassine', pass: 'agent123', label: '🎧 Agent Yassine', color: 'sky', icon: Headphones },
                { user: 'anass', pass: 'agent123', label: '🎧 Agent Anass', color: 'violet', icon: Headphones },
              ].map((item) => {
                const colorMap = {
                  amber: 'hover:border-amber-500/40 bg-amber-500/5 text-amber-400',
                  emerald: 'hover:border-emerald-500/40 bg-emerald-500/5 text-emerald-400',
                  sky: 'hover:border-sky-500/40 bg-sky-500/5 text-sky-400',
                  violet: 'hover:border-violet-500/40 bg-violet-500/5 text-violet-400',
                };
                const IconComponent = item.icon;
                return (
                  <button
                    key={item.user}
                    type="button"
                    onClick={() => handleQuickFill(item.user, item.pass)}
                    className={`flex items-center gap-2 p-2.5 rounded-xl bg-slate-800/50 hover:bg-slate-800/80 border border-slate-700/50 text-left transition-all group cursor-pointer active-scale ${colorMap[item.color]?.split(' ').filter(c => c.startsWith('hover:')).join(' ')}`}
                  >
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${colorMap[item.color]?.split(' ').filter(c => !c.startsWith('hover:')).join(' ')}`}>
                      <IconComponent className="w-3.5 h-3.5" />
                    </div>
                    <div className="truncate">
                      <p className="text-xs font-bold text-slate-200 group-hover:text-white truncate">
                        {item.label}
                      </p>
                      <p className="text-[10px] text-slate-500 truncate">{item.user} / {item.pass}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Roles Details Box */}
        <div className="mt-6 p-4 rounded-2xl bg-slate-900/40 backdrop-blur-sm border border-slate-800/60 text-xs text-slate-400 space-y-2 animate-fade-in-up stagger-2">
          <div className="flex items-center gap-2 font-bold text-slate-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Rôles & Permissions :
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
            <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800/60">
              <span className="font-bold text-amber-400 block mb-1">👑 Admin :</span>
              Dashboard global, Finances, Clés API Maberr & Green API, Gestion équipe complète.
            </div>
            <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800/60">
              <span className="font-bold text-emerald-400 block mb-1">🎧 Agent :</span>
              Leads, Appels & WhatsApp 1-clic, Suivi Colis, Consultation inventaire.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
