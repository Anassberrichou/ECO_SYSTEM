import React, { useState, useRef, useEffect } from 'react';
import { Calendar, ChevronDown, RotateCcw } from 'lucide-react';
import { getPresetDateRange } from '../utils/dateUtils';

const PRESETS = [
  { id: 'all', label: 'Depuis le lancement' },
  { id: 'today', label: "Aujourd'hui" },
  { id: 'yesterday', label: 'Hier' },
  { id: 'week', label: '7 derniers jours' },
  { id: '30days', label: '30 derniers jours' },
  { id: 'month', label: 'Ce mois' },
  { id: 'lastMonth', label: 'Le mois dernier' },
  { id: 'custom', label: 'Custom Range' }
];

function fmtSlash(yyyyMmDd) {
  return yyyyMmDd ? yyyyMmDd.replace(/-/g, '/') : '';
}

export function DateFilterBar({
  dateFilter,
  setDateFilter,
  exactDate,
  setExactDate,
  customStart,
  setCustomStart,
  customEnd,
  setCustomEnd,
  activeCount = null
}) {
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelect = (id) => {
    setDateFilter(id);
    if (setExactDate) setExactDate('');
    if (id !== 'custom') {
      if (setCustomStart) setCustomStart('');
      if (setCustomEnd) setCustomEnd('');
      setOpen(false);
    } else {
      setOpen(false);
    }
  };

  const handleReset = () => {
    setDateFilter('all');
    if (setExactDate) setExactDate('');
    if (setCustomStart) setCustomStart('');
    if (setCustomEnd) setCustomEnd('');
    setOpen(false);
  };

  const getButtonText = () => {
    if (dateFilter === 'custom' || customStart || customEnd) {
      if (customStart && customEnd) return `${fmtSlash(customStart)} - ${fmtSlash(customEnd)}`;
      if (customStart) return `À partir du ${fmtSlash(customStart)}`;
      return 'Custom Range';
    }
    const range = getPresetDateRange(dateFilter);
    if (range) {
      return `${fmtSlash(range.start)} - ${fmtSlash(range.end)}`;
    }
    return 'Depuis le lancement';
  };

  const activePreset = PRESETS.find((p) => p.id === dateFilter) || PRESETS[0];
  const isFiltered = dateFilter !== 'all' || !!exactDate || !!customStart;

  return (
    <div className="flex flex-wrap items-center gap-2.5 text-xs">
      {/* Maberr-style Date Range Dropdown */}
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
            isFiltered
              ? 'bg-rose-50/60 border-rose-300 text-slate-900 shadow-2xs'
              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
          }`}
        >
          <Calendar className="w-4 h-4 text-slate-500" />
          <span className="font-mono">{getButtonText()}</span>
          {dateFilter !== 'all' && dateFilter !== 'custom' && (
            <span className="text-[11px] font-bold text-rose-600 bg-rose-100 px-1.5 py-0.5 rounded-md">
              {activePreset.label}
            </span>
          )}
          <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>

        {open && (
          <div className="absolute left-0 mt-1.5 w-52 bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-50 overflow-hidden">
            {PRESETS.map((preset) => {
              const isActive = dateFilter === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelect(preset.id)}
                  className={`w-full text-left px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Custom Range Date Inputs */}
      {(dateFilter === 'custom' || customStart || customEnd) && (
        <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-xl border border-rose-200 shadow-2xs">
          <input
            type="date"
            value={customStart || ''}
            onChange={(e) => {
              if (setCustomStart) setCustomStart(e.target.value);
              if (setExactDate) setExactDate('');
              setDateFilter('custom');
            }}
            className="text-xs font-mono font-bold text-slate-800 focus:outline-none cursor-pointer"
          />
          <span className="text-slate-400 font-bold">→</span>
          <input
            type="date"
            value={customEnd || ''}
            onChange={(e) => {
              if (setCustomEnd) setCustomEnd(e.target.value);
              if (setExactDate) setExactDate('');
              setDateFilter('custom');
            }}
            className="text-xs font-mono font-bold text-slate-800 focus:outline-none cursor-pointer"
          />
        </div>
      )}

      {/* Reset + Count */}
      {isFiltered && (
        <button
          type="button"
          onClick={handleReset}
          title="Réinitialiser la date"
          className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Réinitialiser</span>
        </button>
      )}

      {activeCount !== null && (
        <span className="text-[11px] font-bold text-slate-400 ml-auto">
          {activeCount} résultat{activeCount > 1 ? 's' : ''}
        </span>
      )}
    </div>
  );
}
export default DateFilterBar;
