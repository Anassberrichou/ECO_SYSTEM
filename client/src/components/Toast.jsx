import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export function Toast({ toast, onClose }) {
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    if (!toast) {
      setIsExiting(false);
      return;
    }

    const exitTimer = setTimeout(() => {
      setIsExiting(true);
    }, 4000);

    const removeTimer = setTimeout(() => {
      onClose();
    }, 4300);

    return () => {
      clearTimeout(exitTimer);
      clearTimeout(removeTimer);
    };
  }, [toast]);

  if (!toast) return null;

  const isSuccess = toast.type === 'success';
  const isError = toast.type === 'error';

  const colorConfig = isSuccess
    ? {
        bg: 'bg-slate-900/95',
        border: 'border-emerald-500/30',
        icon: <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />,
        progress: 'bg-emerald-500'
      }
    : isError
    ? {
        bg: 'bg-slate-900/95',
        border: 'border-rose-500/30',
        icon: <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />,
        progress: 'bg-rose-500'
      }
    : {
        bg: 'bg-slate-900/95',
        border: 'border-blue-500/30',
        icon: <Info className="w-4 h-4 text-blue-400 shrink-0" />,
        progress: 'bg-blue-500'
      };

  return (
    <div className={`fixed bottom-5 right-5 z-50 ${isExiting ? 'animate-toast-out' : 'animate-toast-in'}`}>
      <div
        className={`relative flex items-center gap-3 pl-4 pr-3 py-3.5 rounded-2xl shadow-2xl shadow-black/30 text-xs font-semibold border backdrop-blur-xl overflow-hidden ${colorConfig.bg} ${colorConfig.border} text-white`}
      >
        {colorConfig.icon}
        <span className="max-w-xs leading-relaxed">{toast.message}</span>

        <button
          onClick={() => {
            setIsExiting(true);
            setTimeout(onClose, 200);
          }}
          className="ml-2 p-1 text-slate-400 hover:text-white transition-colors cursor-pointer rounded-lg hover:bg-white/10"
        >
          <X className="w-3.5 h-3.5" />
        </button>

        {/* Animated progress bar */}
        <div className={`toast-progress ${colorConfig.progress} opacity-60`} />
      </div>
    </div>
  );
}
