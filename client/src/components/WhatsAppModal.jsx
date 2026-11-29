import React, { useState } from 'react';
import { X, MessageSquare, Send, ExternalLink, Bot } from 'lucide-react';

export function WhatsAppModal({ isOpen, onClose, target, settings, onSendWhatsApp }) {
  if (!isOpen || !target) return null;

  const templates = settings?.whatsappTemplates || {
    'Pas de reponse 1':
      `السلام {nom} 👋\n` +
      `حاولنا نتواصلو معاك بخصوص الطلب ديالك ({produit}) باش نأكدوه ونصيفطوه ليك.\n` +
      `جاوبنا ملي تقرا الرسالة، شكراً 🙏`,
    'Pas de reponse 2':
      'Salam {nom}, hada 2ème rappel bach nkonfirmiw commande dyalek ({produit}). Ila mabghitich, 3afak 3lemna bach nlghiwha.',
    'Pas de reponse 3':
      'Salam {nom}, hada akhir rappel dyal commande ({produit}). Ila matjawabnach, ghadi ntlgho commande automatiquement.',
    'Att de répondre':
      "السلام عليكم {nom} 👋\nبخصوص الطلب ديالكم ({produit})، واش مازال مهتمين به؟\nإلا كنتو باغين تأكدو الطلب، جاوبونا باش نوجده ليكم . شكراً على ثقتكم 🙏",
  };

  const [selectedTemplateKey, setSelectedTemplateKey] = useState('Pas de reponse 1');
  const [customMessage, setCustomMessage] = useState('');
  const [sending, setSending] = useState(false);

  const nom = target.nom || target.destinataire || 'Client';
  const produit = target.produit || target.marchandise || 'votre commande';
  const phone = target.telephone || '';

  const activeMessage =
    selectedTemplateKey === 'CUSTOM'
      ? customMessage
      : (templates[selectedTemplateKey] || '')
        .replace(/{nom}/g, nom)
        .replace(/{produit}/g, produit);

  const handleSendGreenApi = async () => {
    setSending(true);
    await onSendWhatsApp(target.id, {
      etat: selectedTemplateKey !== 'CUSTOM' ? selectedTemplateKey : undefined,
      customMessage: selectedTemplateKey === 'CUSTOM' ? customMessage : undefined,
    });
    setSending(false);
    onClose();
  };

  const handleOpenWhatsAppWeb = () => {
    const formatted = '212' + String(phone).replace(/^0/, '').replace(/\D/g, '');
    const url = `https://wa.me/${formatted}?text=${encodeURIComponent(activeMessage)}`;
    window.open(url, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
        <div className="flex justify-between items-center border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-base">Rappel WhatsApp</h3>
              <p className="text-[11px] text-slate-500">
                Destinataire: {nom} ({phone})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Choisir le Modèle de Relance</label>
            <select
              value={selectedTemplateKey}
              onChange={(e) => {
                setSelectedTemplateKey(e.target.value);
                if (e.target.value === 'CUSTOM' && !customMessage) {
                  setCustomMessage(`Salam ${nom}, concernant commande ${produit}...`);
                }
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="Pas de reponse 1">📵 1er Rappel (Pas de réponse 1)</option>
              <option value="Pas de reponse 2">📵 2ème Rappel (Pas de réponse 2)</option>
              <option value="Pas de reponse 3">📵 3ème Rappel (Dernier avertissement)</option>
              <option value="Att de répondre">💬 Att de répondre</option>
              <option value="CUSTOM">✍️ Message Personnalisé</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Aperçu du Message (Darija)</label>
            {selectedTemplateKey === 'CUSTOM' ? (
              <textarea
                rows="4"
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 text-xs"
              />
            ) : (
              <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-slate-800 text-xs leading-relaxed font-medium">
                {activeMessage}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center gap-2">
            <button
              type="button"
              onClick={handleOpenWhatsAppWeb}
              className="w-full sm:w-auto flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Ouvrir WhatsApp Web</span>
            </button>

            <button
              type="button"
              onClick={handleSendGreenApi}
              disabled={sending}
              className="w-full sm:w-auto flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow-md shadow-emerald-600/20 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Envoi...' : 'Envoyer Automatique'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
