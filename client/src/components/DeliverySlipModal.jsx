import React, { useRef } from 'react';
import { X, Printer, Package } from 'lucide-react';

export function DeliverySlipModal({ order, onClose }) {
  const handlePrint = () => {
    window.print();
  };

  if (!order) return null;

  const today = new Date().toLocaleDateString('fr-FR');
  const slipNumber = `BL-${(order.codeSuivi || '').slice(-6) || Date.now().toString().slice(-6)}`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      {/* Print-specific styles */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .print-slip, .print-slip * { visibility: visible !important; }
          .print-slip { position: absolute; left: 0; top: 0; width: 100%; padding: 20px; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden">
        {/* Modal actions bar (hidden on print) */}
        <div className="no-print flex items-center justify-between p-4 border-b border-slate-100">
          <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
            <Package className="w-4 h-4 text-rose-600" />
            Bon de Livraison
          </h3>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimer
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable slip content */}
        <div className="print-slip p-8" style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '3px solid #e11d48', paddingBottom: '16px', marginBottom: '20px' }}>
            <div>
              <h1 style={{ fontSize: '24px', fontWeight: '900', margin: 0, color: '#0f172a' }}>
                ECO_<span style={{ color: '#e11d48' }}>SYSTEM</span> Pro
              </h1>
              <p style={{ fontSize: '11px', color: '#64748b', margin: '4px 0 0 0' }}>Livraison Cash on Delivery - Maroc</p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <p style={{ fontSize: '14px', fontWeight: '800', color: '#0f172a', margin: 0 }}>BON DE LIVRAISON</p>
              <p style={{ fontSize: '11px', color: '#64748b', margin: '4px 0 0 0' }}>N° {slipNumber}</p>
              <p style={{ fontSize: '11px', color: '#64748b', margin: '2px 0 0 0' }}>Date: {today}</p>
            </div>
          </div>

          {/* Sender & Receiver Boxes */}
          <div style={{ display: 'flex', gap: '16px', marginBottom: '20px' }}>
            {/* Sender */}
            <div style={{ flex: 1, border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px' }}>
              <p style={{ fontSize: '10px', fontWeight: '800', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '1px', margin: '0 0 8px 0' }}>
                EXPÉDITEUR
              </p>
              <p style={{ fontSize: '13px', fontWeight: '700', color: '#0f172a', margin: '0 0 4px 0' }}>Maberr COD Pro</p>
              <p style={{ fontSize: '11px', color: '#64748b', margin: '0 0 2px 0' }}>Casablanca, Maroc</p>
              <p style={{ fontSize: '11px', color: '#64748b', margin: 0 }}>Maberr Delivery Partner</p>
            </div>

            {/* Receiver */}
            <div style={{ flex: 1, border: '2px solid #0f172a', borderRadius: '8px', padding: '12px', background: '#f8fafc' }}>
              <p style={{ fontSize: '10px', fontWeight: '800', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '1px', margin: '0 0 8px 0' }}>
                DESTINATAIRE
              </p>
              <p style={{ fontSize: '14px', fontWeight: '800', color: '#0f172a', margin: '0 0 4px 0' }}>{order.destinataire || '—'}</p>
              <p style={{ fontSize: '12px', color: '#334155', margin: '0 0 2px 0' }}>📱 {order.telephone || '—'}</p>
              <p style={{ fontSize: '12px', color: '#334155', margin: '0 0 2px 0' }}>📍 {order.ville || '—'}</p>
              <p style={{ fontSize: '11px', color: '#64748b', margin: 0 }}>{order.adresse || ''}</p>
            </div>
          </div>

          {/* Order Details Table */}
          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '20px', fontSize: '12px' }}>
            <thead>
              <tr style={{ background: '#0f172a', color: 'white' }}>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: '700', fontSize: '11px', textTransform: 'uppercase' }}>Désignation</th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: '700', fontSize: '11px', textTransform: 'uppercase' }}>Détails</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '10px 12px', fontWeight: '600', color: '#64748b' }}>Code Suivi</td>
                <td style={{ padding: '10px 12px', fontWeight: '800', color: '#0f172a', fontFamily: 'monospace' }}>{order.codeSuivi || '—'}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
                <td style={{ padding: '10px 12px', fontWeight: '600', color: '#64748b' }}>Marchandise</td>
                <td style={{ padding: '10px 12px', fontWeight: '700', color: '#0f172a' }}>
                  {order.marchandise || '—'}
                  {order.variante && <span style={{ color: '#64748b', fontWeight: '400' }}> ({order.variante})</span>}
                </td>
              </tr>
              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '10px 12px', fontWeight: '600', color: '#64748b' }}>Quantité</td>
                <td style={{ padding: '10px 12px', fontWeight: '700', color: '#0f172a' }}>{order.quantite || 1}</td>
              </tr>
              <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
                <td style={{ padding: '10px 12px', fontWeight: '600', color: '#64748b' }}>Ville de Livraison</td>
                <td style={{ padding: '10px 12px', fontWeight: '700', color: '#0f172a' }}>{order.ville || '—'}</td>
              </tr>
              <tr style={{ background: '#fef3c7' }}>
                <td style={{ padding: '12px', fontWeight: '800', color: '#92400e', fontSize: '13px' }}>💰 MONTANT COD</td>
                <td style={{ padding: '12px', fontWeight: '900', color: '#92400e', fontSize: '16px' }}>
                  {order.montantCOD || order.prix || '—'} DH
                </td>
              </tr>
            </tbody>
          </table>

          {/* Signatures */}
          <div style={{ display: 'flex', gap: '24px', marginBottom: '20px' }}>
            <div style={{ flex: 1, border: '1px solid #e2e8f0', borderRadius: '8px', padding: '16px', textAlign: 'center' }}>
              <p style={{ fontSize: '10px', fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase', margin: '0 0 40px 0' }}>Signature Livreur</p>
              <div style={{ borderTop: '1px dashed #cbd5e1', paddingTop: '8px' }}>
                <p style={{ fontSize: '10px', color: '#94a3b8', margin: 0 }}>Nom & Signature</p>
              </div>
            </div>
            <div style={{ flex: 1, border: '1px solid #e2e8f0', borderRadius: '8px', padding: '16px', textAlign: 'center' }}>
              <p style={{ fontSize: '10px', fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase', margin: '0 0 40px 0' }}>Signature Client</p>
              <div style={{ borderTop: '1px dashed #cbd5e1', paddingTop: '8px' }}>
                <p style={{ fontSize: '10px', color: '#94a3b8', margin: 0 }}>Nom & Signature</p>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div style={{ textAlign: 'center', borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
            <p style={{ fontSize: '10px', color: '#94a3b8', margin: 0 }}>
              Maberr Delivery — Propulsé par MaberrCOD Pro • Document non contractuel
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
