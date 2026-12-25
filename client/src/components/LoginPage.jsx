import React, { useState } from 'react';
import {
  Truck,
  Lock,
  User,
  ShieldCheck,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  Boxes,
  BarChart3,
  CheckCircle2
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
      setError("Veuillez saisir votre nom d'utilisateur et votre mot de passe.");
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
      setError('Erreur de connexion au serveur. Veuillez réessayer.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060913] text-white flex relative overflow-hidden font-sans">
      {/* Ambient background glow */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-32 -left-32 w-[520px] h-[520px] bg-rose-600/12 rounded-full blur-[130px]" />
        <div className="absolute -bottom-32 -right-32 w-[480px] h-[480px] bg-amber-500/10 rounded-full blur-[130px]" />
        <div
          className="absolute inset-0 opacity-[0.035]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.12) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
      </div>

      {/* Left Brand Panel (Desktop) */}
      <div className="hidden lg:flex lg:w-1/2 relative z-10 flex-col justify-between p-12 xl:p-16 border-r border-white/[0.06] bg-gradient-to-br from-slate-900/60 via-[#070b16]/80 to-[#050811]">
        {/* Brand Header */}
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 via-rose-600 to-amber-500 flex items-center justify-center shadow-xl shadow-rose-600/25 ring-1 ring-white/20">
            <Truck className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-black tracking-tight text-white">
                ECO_<span className="text-transparent bg-clip-text bg-gradient-to-r from-rose-400 to-amber-400">SYSTEM</span>
              </span>
              <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-widest rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/25">
                PRO
              </span>
            </div>
            <p className="text-xs text-slate-400 font-medium">Plateforme E-Commerce COD Maroc</p>
          </div>
        </div>

        {/* Center Pitch */}
        <div className="space-y-8 max-w-lg">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Espace Professionnel Sécurisé
            </span>
            <h2 className="text-4xl font-black tracking-tight leading-tight text-white">
              Gérez vos leads, colis et stocks{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-rose-400 via-orange-400 to-amber-300">
                en temps réel.
              </span>
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Centralisez WhatsApp, Shopify, Maberr Express, Forcelog, votre inventaire et votre équipe dans une seule interface rapide et fiable.
            </p>
          </div>

          <div className="space-y-3.5">
            {[
              {
                icon: Truck,
                color: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
                title: 'Multi-Transporteurs Synchronisés',
                desc: 'Expédition 1-clic et suivi automatique Maberr & Forcelog.'
              },
              {
                icon: Boxes,
                color: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
                title: 'Inventaire Intelligent en Direct',
                desc: 'Calcul automatique Sorties, Vendus, Retours et Réserves.'
              },
              {
                icon: BarChart3,
                color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
                title: 'CRM Anti-Fraude & Équipe',
                desc: 'Scoring clients, gestion des accès par rôle et statistiques.'
              }
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-white/[0.025] border border-white/[0.06]"
                >
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${item.color}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">{item.title}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span>© {new Date().getFullYear()} ECO_SYSTEM PRO</span>
          <span className="flex items-center gap-1.5 text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Accès chiffré & protégé
          </span>
        </div>
      </div>

      {/* Right Login Form Panel */}
      <div className="w-full lg:w-1/2 relative z-10 flex flex-col justify-center items-center p-5 sm:p-8">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile Brand Header */}
          <div className="lg:hidden text-center space-y-3">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-rose-500 via-rose-600 to-amber-500 text-white shadow-xl shadow-rose-600/25 ring-1 ring-white/20">
              <Truck className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center justify-center gap-2">
                <h1 className="text-2xl font-black tracking-tight text-white">
                  ECO_<span className="text-transparent bg-clip-text bg-gradient-to-r from-rose-400 to-amber-400">SYSTEM</span>
                </h1>
                <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-widest rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/25">
                  PRO
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">Plateforme E-Commerce COD Maroc</p>
            </div>
          </div>

          {/* Login Card */}
          <div className="bg-slate-900/75 backdrop-blur-2xl border border-white/10 rounded-3xl p-7 sm:p-9 shadow-2xl shadow-black/50 relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-rose-500/70 to-transparent" />

            <div className="mb-7">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-bold mb-3">
                <ShieldCheck className="w-3.5 h-3.5" />
                Connexion Sécurisée
              </div>
              <h2 className="text-2xl font-black text-white tracking-tight">Bon retour</h2>
              <p className="text-xs text-slate-400 mt-1">
                Connectez-vous avec vos identifiants personnels pour accéder à votre espace.
              </p>
            </div>

            {error && (
              <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5 text-rose-300 text-xs font-medium">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Username */}
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-2 uppercase tracking-wider">
                  Nom d'utilisateur
                </label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500 group-focus-within:text-rose-400 transition-colors">
                    <User className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Entrez votre identifiant"
                    className="w-full pl-10 pr-4 py-3.5 bg-slate-950/70 border border-slate-700/70 rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10 transition-all font-medium"
                    required
                    autoFocus
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-2 uppercase tracking-wider">
                  Mot de passe
                </label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500 group-focus-within:text-rose-400 transition-colors">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-11 py-3.5 bg-slate-950/70 border border-slate-700/70 rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10 transition-all font-medium"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Afficher ou masquer le mot de passe"
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-200 cursor-pointer transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-3.5 px-4 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-rose-600 via-rose-500 to-amber-500 hover:from-rose-500 hover:to-amber-400 focus:outline-none focus:ring-4 focus:ring-rose-500/20 shadow-lg shadow-rose-600/25 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Vérification en cours...</span>
                  </>
                ) : (
                  <>
                    <span>Se Connecter</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-white/[0.06] text-center">
              <p className="text-[11px] text-slate-500">
                🔒 Accès réservé aux membres autorisés. Contactez l'administrateur pour créer ou réinitialiser votre compte.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
