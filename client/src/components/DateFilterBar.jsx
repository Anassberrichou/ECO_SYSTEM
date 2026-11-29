import React, { useState } from 'react';
import { Calendar, X, RotateCcw, Filter, ChevronDown } from 'lucide-react';

export function DateFilterBar({
  dateFilter,
  setDateFilter,
  exactDate,
  setExactDate,
  customStart,
  setCustomStart,
  customEnd,
  setCustomEnd,
  activeCount = null,
  label = 'Filtrer par date :'
}) {
  const [showRange, setShowRange] = useState(false);

  const handlePresetClick = (presetId) => {
    setDateFilter(presetId);
    setShowRange(false);
    if (presetId !== 'exact' && presetId !== 'custom') {
      if (setExactDate) setExactDate('');
      if (setCustomStart) setCustomStart('');
      if (setCustomEnd) setCustomEnd('');
    }
  };

  const handleExactDateChange = (val) => {
    if (setExactDate) setExactDate(val);
    if (val) {
      setDateFilter('exact');
      if (setCustomStart) setCustomStart('');
      if (setCustomEnd) setCustomEnd('');
    } else {
      setDateFilter('all');
    }
  };

  const handleReset = () => {
    setDateFilter('all');
    setShowRange(false);
    if (setExactDate) setExactDate('');
    if (setCustomStart) setCustomStart('');
    if (setCustomEnd) setCustomEnd('');
  };

  const hasActiveFilter = dateFilter !== 'all' || !!exactDate || !!customStart;

  // Format exactDate to French DD/MM/YYYY for display badge
  const formatDisplayDate = (dStr) => {
    if (!dStr) return '';
    const parts = dStr.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return dStr;
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-2.5 rounded-2xl border border-slate-200/80 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 font-extrabold text-slate-800 mr-1">
          <Calendar className="w-4 h-4 text-rose-600" />
          <span className="hidden sm:inline">{label}</span>
        </div>

        {/* Preset Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'Toutes dates' },
            { id: 'today', label: "Aujourd'hui" },
            { id: 'week', label: 'Cette semaine' },
            { id: 'month', label: 'Ce mois' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => handlePresetClick(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                dateFilter === f.id && !exactDate && !customStart
                  ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Exact Single Date Picker */}
        <div className="flex items-center gap-1.5 border-l border-slate-200 pl-2">
          <span className="text-slate-600 font-extrabold text-[11px] hidden md:inline">Date exacte :</span>
          <input
            type="date"
            value={exactDate || ''}
            onChange={(e) => handleExactDateChange(e.target.value)}
            className={`px-2.5 py-1 rounded-xl border text-xs font-bold font-mono focus:outline-none focus:ring-2 focus:ring-rose-500/20 cursor-pointer transition-all ${
              exactDate || dateFilter === 'exact'
                ? 'bg-rose-50 border-rose-500 text-rose-900 font-black shadow-xs'
                : 'bg-white border-slate-200 text-slate-700'
            }`}
          />
        </div>

        {/* Range mode toggle button */}
        <button
          type="button"
          onClick={() => setShowRange(!showRange)}
          className={`px-2.5 py-1 rounded-xl border font-bold text-[11px] cursor-pointer transition-all ${
            showRange || customStart
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
          }`}
        >
          Période (Du/Au)
        </button>

        {/* Range Input Fields if enabled */}
        {(showRange || customStart) && (
          <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200">
            <input
              type="date"
              placeholder="Du"
              value={customStart || ''}
              onChange={(e) => {
                if (setCustomStart) setCustomStart(e.target.value);
                if (setExactDate) setExactDate('');
                setDateFilter('custom');
              }}
              className="px-2 py-0.5 text-xs font-mono font-bold"
            />
            <span className="text-slate-400 font-bold">à</span>
            <input
              type="date"
              placeholder="Au"
              value={customEnd || ''}
              onChange={(e) => {
                if (setCustomEnd) setCustomEnd(e.target.value);
                if (setExactDate) setExactDate('');
                setDateFilter('custom');
              }}
              className="px-2 py-0.5 text-xs font-mono font-bold"
            />
          </div>
        )}
      </div>

      {/* Active Filter Info Badge & Reset Button */}
      {hasActiveFilter && (
        <div className="flex items-center gap-2">
          {exactDate && (
            <span className="px-2.5 py-1 rounded-xl bg-rose-100 text-rose-900 font-black text-[11px] border border-rose-200 flex items-center gap-1">
              <span>📅 {formatDisplayDate(exactDate)}</span>
            </span>
          )}

          {activeCount !== null && (
            <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 font-black text-[10px]">
              {activeCount} résultat{activeCount > 1 ? 's' : ''}
            </span>
          )}

          <button
            type="button"
            onClick={handleReset}
            title="Réinitialiser les filtres de date"
            className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-bold cursor-pointer transition-all"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Effacer le filtre</span>
          </button>
        </div>
      )}
    </div>
  );
}
