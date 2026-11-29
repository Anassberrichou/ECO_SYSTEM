import React, { useState } from 'react';
import { ShieldAlert, ShieldCheck, Shield, AlertTriangle, UserX } from 'lucide-react';

export function ScoreBadge({ scoreData, compact = false }) {
  const [showTooltip, setShowTooltip] = useState(false);

  if (!scoreData) return null;

  const { score = 75, level = 'NEW', label = 'Nouveau client', isBlacklisted = false, motif = '', stats = {} } = scoreData;

  const getStyle = () => {
    if (isBlacklisted || level === 'BLACKLIST') {
      return {
        bg: 'bg-rose-100 text-rose-800 border-rose-300',
        icon: UserX,
        color: 'text-rose-600',
      };
    }
    if (level === 'HIGH_RISK' || score <= 30) {
      return {
        bg: 'bg-rose-50 text-rose-700 border-rose-200',
        icon: ShieldAlert,
        color: 'text-rose-600',
      };
    }
    if (level === 'MEDIUM_RISK' || score <= 50) {
      return {
        bg: 'bg-amber-50 text-amber-800 border-amber-200',
        icon: AlertTriangle,
        color: 'text-amber-600',
      };
    }
    if (level === 'VIP_SAFE' || level === 'SAFE' || score >= 90) {
      return {
        bg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        icon: ShieldCheck,
        color: 'text-emerald-600',
      };
    }
    return {
      bg: 'bg-slate-100 text-slate-700 border-slate-200',
      icon: Shield,
      color: 'text-slate-500',
    };
  };

  const style = getStyle();
  const Icon = style.icon;

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        onClick={() => setShowTooltip(!showTooltip)}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold transition-all cursor-pointer ${style.bg}`}
      >
        <Icon className={`w-3 h-3 ${style.color}`} />
        {!compact && <span>{isBlacklisted ? 'BLACKLIST' : `${score}%`}</span>}
      </button>

      {/* Popover Tooltip */}
      {showTooltip && (
        <div className="absolute z-50 bottom-full mb-1.5 left-0 w-64 p-3 bg-slate-900 text-white rounded-xl shadow-2xl text-[11px] space-y-1.5 pointer-events-none">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1">
            <span className="font-black flex items-center gap-1">
              <Icon className="w-3.5 h-3.5 text-amber-400" />
              Score Client : {score}%
            </span>
            <span className="text-[10px] font-mono text-slate-400">{level}</span>
          </div>

          <p className="font-semibold text-slate-200">{label}</p>

          {motif && (
            <p className="text-rose-400 font-medium text-[10px] bg-rose-950/60 p-1.5 rounded-lg border border-rose-800">
              ⚠️ {motif}
            </p>
          )}

          {stats && (stats.total > 0 || stats.delivered > 0 || stats.returned > 0) && (
            <div className="grid grid-cols-3 gap-1 pt-1 border-t border-slate-800 text-center text-[10px]">
              <div className="bg-slate-800/80 p-1 rounded">
                <span className="text-slate-400 block">Total</span>
                <span className="font-bold text-white">{stats.total || 0}</span>
              </div>
              <div className="bg-emerald-950/60 p-1 rounded text-emerald-400 border border-emerald-800">
                <span className="block">Livrées</span>
                <span className="font-bold">{stats.delivered || 0}</span>
              </div>
              <div className="bg-rose-950/60 p-1 rounded text-rose-400 border border-rose-800">
                <span className="block">Retours</span>
                <span className="font-bold">{stats.returned || 0}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
