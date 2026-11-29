import React from 'react';

// Official colors & labels map directly from Maberr Delivery API (/liststatus)
const MABERR_STATUS_DATA = {
  "NEW_PARCEL":          { label: "🆕 En Attente", color: "#3b90ff" },
  "WAITING_PICKUP":      { label: "⏳ Ramassage en cours", color: "#9c00bf" },
  "PICKED_UP":           { label: "📦 Ramassé", color: "#a700cc" },
  "SENT":                { label: "📬 En transit", color: "#ae00ed" },
  "RECEIVED":            { label: "🏢 Distribué", color: "#d621ff" },
  "DISTRIBUTION":        { label: "🚚 En cours de livraison", color: "#ac00cf" },
  "IN_PROGRESS":         { label: "🔄 En action", color: "#bc00c9" },
  "RETURNED":            { label: "↩️ Retourné", color: "#e80042" },
  "DELIVERED":           { label: "✅ Livré", color: "#60ebb6" },
  "POSTPONED":           { label: "📅 Reporté", color: "#eb6d00" },
  "NOANSWER":            { label: "📵 J 1 Pas de réponse SMS", color: "#a6a6a6" },
  "UNREACHABLE":         { label: "🚫 Injoignable", color: "#a8a8a8" },
  "OUT_OF_AREA":         { label: "🗺️ Hors-zone", color: "#db005b" },
  "CANCELED":            { label: "❌ Annulé", color: "#e0144e" },
  "REFUSE":              { label: "🙅 Refusé", color: "#cc003a" },
  "SENT_BY_AMANA":       { label: "📨 Expédié par AMANA", color: "#65708f" },
  "RETURN_BY_AMANA":     { label: "↩️ En retour par AMANA", color: "#d4004a" },
  "ERR":                 { label: "⚠️ Numéro Erroné", color: "#969696" },
  "DEUX":                { label: "📵 J 2 Pas Réponse", color: "#a3a3a3" },
  "TROIS":               { label: "📵 J 3 Pas Réponse", color: "#949494" },
  "CANCELED_BY_VENDEUR": { label: "❌ Annulé par Vendeur", color: "#ff0000" },
  "CLIENT_INTERESE":     { label: "👍 Client intéressé", color: "#3bb4ff" },
  "PROGRAMMER":          { label: "🗓️ Programmé", color: "#ed5f00" },
  "EN_VOYAGE":           { label: "✈️ En Voyage", color: "#7d7d7d" },
  "RELENCE_NEW_CLIENT":  { label: "🔁 Relancé nouveau client", color: "#9e008e" },
  "WAIT_RELANCE":        { label: "⏳ Attente de relancer", color: "#830091" },
  "BV":                  { label: "📞 Boîte Vocale", color: "#ff9d00" },
  "SMMPDR":              { label: "📵 Suivi J1 — Pas de réponse", color: "#dbdbdb" },
  "SMMR":                { label: "📅 Reporté (Suivi)", color: "#ff8800" },
  "SMMCI":               { label: "👍 Client intéressant (Suivi)", color: "#29a661" },
  "NESMM":               { label: "⚠️ Numéro Erroné (Suivi)", color: "#e80909" },
  "ISMM":                { label: "🚫 Injoignable (Suivi)", color: "#b0b0b0" },
  "ASMM":                { label: "❌ Annulé (Suivi)", color: "#f02222" },
  "EVSMM":               { label: "✈️ En Voyage (Suivi)", color: "#666666" },
  "CLSMM":               { label: "🔄 Demande de retour", color: "#0050f0" },
  "ENDOMMAGER":          { label: "💥 Endommagé", color: "#ff6bf3" },
  "CONF":                { label: "✔️ Confirmé (Suivi)", color: "#58d673" },
  "SJ2PR":               { label: "📵 Suivi J2 — Pas de réponse", color: "#bfbfbf" },
  "SJ3PR":               { label: "📵 Suivi J3 — Pas de réponse", color: "#969696" },

  // Text aliases from Sheet or Maberr text responses
  "En Attente":          { label: "🆕 En Attente", color: "#1662ff" },
  "Ramassage en cours":  { label: "⏳ Ramassage en cours", color: "#ffa500" },
  "Ramassé":             { label: "📦 Ramassé", color: "#90ee90" },
  "En transit":          { label: "📬 En transit", color: "#0000ff" },
  "Distribué":           { label: "🏢 Distribué", color: "#006400" },
  "En cours de livraison":{ label: "🚚 En cours de livraison", color: "#28ff8b" },
  "En action":           { label: "🔄 En action", color: "#7c01ff" },
  "Retourné":            { label: "↩️ Retourné", color: "#db0000" },
  "Livré":               { label: "✅ Livré", color: "#00fa00" },
  "Reporté":             { label: "📅 Reporté", color: "#ff5300" },
  "Injoignable":         { label: "🚫 Injoignable", color: "#e7e300" },
  "Hors-zone":           { label: "🗺️ Hors-zone", color: "#310800" },
  "Annulé":              { label: "❌ Annulé", color: "#ef0000" },
  "Refusé":              { label: "🙅 Refusé", color: "#e40000" },
  "Pas de reponse 1":    { label: "📵 Pas de réponse 1", color: "#f1f000" },
  "Pas de reponse 2":    { label: "📵 Pas de réponse 2", color: "#3a88fe" },
  "Pas de reponse 3":    { label: "📵 Pas de réponse 3", color: "#0042aa" },
};

function isColorDark(hex) {
  if (!hex) return false;
  hex = hex.replace("#", "");
  if (hex.length !== 6) return false;
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness < 135;
}

export function StatusBadge({ status, label, onChange }) {
  const match = MABERR_STATUS_DATA[status] || MABERR_STATUS_DATA[label] || {};
  const bg = match.color || "#64748b";
  const displayLabel = label || match.label || status || "Inconnu";
  const dark = isColorDark(bg);
  const textColor = dark ? "#ffffff" : "#0f172a";

  if (!onChange) {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold shadow-xs transition-all"
        style={{
          backgroundColor: bg,
          color: textColor,
          border: bg === '#ffffff' || bg === '#f1f000' || bg === '#90ee90' || bg === '#28ff8b' ? '1px solid rgba(0,0,0,0.1)' : 'none'
        }}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70 animate-pulse"></span>
        {displayLabel}
      </span>
    );
  }

  // Interactive Dropdown Mode
  return (
    <select
      value={status || "NEW_PARCEL"}
      onChange={(e) => onChange(e.target.value)}
      className="text-xs font-semibold px-2 py-1 rounded-full shadow-xs cursor-pointer outline-none transition-all"
      style={{
        backgroundColor: bg,
        color: textColor,
        border: '1px solid rgba(0,0,0,0.15)'
      }}
    >
      <optgroup label="── Fréquents & En Cours ──">
        <option value="DISTRIBUTION">🚚 En cours de livraison</option>
        <option value="SENT">📬 En transit</option>
        <option value="IN_PROGRESS">🔄 En action</option>
        <option value="NEW_PARCEL">🆕 En Attente</option>
        <option value="PICKED_UP">📦 Ramassé</option>
        <option value="RECEIVED">🏢 Distribué</option>
      </optgroup>
      <optgroup label="── Pas de réponse / Suivi ──">
        <option value="NOANSWER">📵 J 1 Pas de réponse</option>
        <option value="DEUX">📵 J 2 Pas de réponse</option>
        <option value="TROIS">📵 J 3 Pas de réponse</option>
        <option value="POSTPONED">📅 Reporté</option>
        <option value="CLIENT_INTERESE">👍 Client intéressé</option>
        <option value="PROGRAMMER">🗓️ Programmé</option>
        <option value="UNREACHABLE">🚫 Injoignable</option>
        <option value="BV">📞 Boîte Vocale</option>
        <option value="EN_VOYAGE">✈️ En Voyage</option>
      </optgroup>
      <optgroup label="── Suivi Maberr (SMM) ──">
        <option value="SMMPDR">📵 Suivi J1 — Pas de réponse</option>
        <option value="SJ2PR">📵 Suivi J2 — Pas de réponse</option>
        <option value="SJ3PR">📵 Suivi J3 — Pas de réponse</option>
        <option value="SMMR">📅 Reporté (Suivi)</option>
        <option value="SMMCI">👍 Client intéressant (Suivi)</option>
        <option value="CONF">✔️ Confirmé (Suivi)</option>
        <option value="CLSMM">🔄 Demande de retour</option>
      </optgroup>
      <optgroup label="── Finaux (Livré / Retour / Annulé) ──">
        <option value="DELIVERED">✅ Livré</option>
        <option value="RETURNED">↩️ Retourné</option>
        <option value="CANCELED">❌ Annulé</option>
        <option value="REFUSE">🙅 Refusé</option>
        <option value="OUT_OF_AREA">🗺️ Hors-zone</option>
        <option value="ERR">⚠️ Numéro Erroné</option>
      </optgroup>
    </select>
  );
}

export function ConfirmationBadge({ status, onChange }) {
  const styles = {
    "Valider": "bg-emerald-100 text-emerald-800 border-emerald-300",
    "Réserve": "bg-amber-100 text-amber-800 border-amber-300",
    "Att de répondre": "bg-orange-100 text-orange-800 border-orange-300",
    "Annuler": "bg-rose-100 text-rose-800 border-rose-300",
    "Pas de reponse 1": "bg-blue-100 text-blue-800 border-blue-300",
    "Pas de reponse 2": "bg-indigo-100 text-indigo-800 border-indigo-300",
    "Pas de reponse 3": "bg-purple-100 text-purple-800 border-purple-300",
    "Converti": "bg-teal-100 text-teal-800 border-teal-300",
  };

  const currentStyle = styles[status] || "bg-slate-100 text-slate-800 border-slate-300";

  if (!onChange) {
    return (
      <span className={`inline-block px-2.5 py-1 rounded-md text-xs font-medium border ${currentStyle}`}>
        {status || 'Réserve'}
      </span>
    );
  }

  return (
    <select
      value={status || "Réserve"}
      onChange={(e) => onChange(e.target.value)}
      className={`text-xs font-semibold px-2 py-1 rounded-md border cursor-pointer outline-none transition-all ${currentStyle}`}
    >
      <option value="Réserve">⏳ Réserve</option>
      <option value="Att de répondre">💬 Att de répondre (WA)</option>
      <option value="Valider">✅ Valider (Convertir)</option>
      <option value="Annuler">❌ Annuler</option>
      <option value="Pas de reponse 1">📵 Pas de réponse 1 (WA)</option>
      <option value="Pas de reponse 2">📵 Pas de réponse 2 (WA)</option>
      <option value="Pas de reponse 3">📵 Pas de réponse 3 (WA)</option>
      <option value="Converti">🎉 Converti</option>
    </select>
  );
}
