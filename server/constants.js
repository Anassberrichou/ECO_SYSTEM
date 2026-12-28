// Official Maberr Delivery statuses directly from Maberr API (/liststatus)
const MABERR_STATUS_MAP = {
  "NEW_PARCEL":          { label: "🆕 En Attente", color: "#3b90ff", name: "En Attente" },
  "WAITING_PICKUP":      { label: "⏳ Ramassage en cours", color: "#9c00bf", name: "Ramassage en cours" },
  "PICKED_UP":           { label: "📦 Ramassé", color: "#a700cc", name: "Ramassé" },
  "SENT":                { label: "📬 En transit", color: "#ae00ed", name: "En transit" },
  "RECEIVED":            { label: "🏢 Distribué", color: "#d621ff", name: "Distribué" },
  "DISTRIBUTION":        { label: "🚚 En cours de livraison", color: "#ac00cf", name: "En cours de livraison" },
  "IN_PROGRESS":         { label: "🔄 En action", color: "#bc00c9", name: "En action" },
  "RETURNED":            { label: "↩️ Retourné", color: "#e80042", name: "Retourné" },
  "RECU_PAR_CLIENT":     { label: "📦 Reçu par client", color: "#b91c1c", name: "Reçu par client" },
  "DELIVERED":           { label: "✅ Livré", color: "#60ebb6", name: "Livré" },
  "POSTPONED":           { label: "📅 Reporté", color: "#eb6d00", name: "Reporté" },
  "NOANSWER":            { label: "📵 J 1 Pas de réponse SMS", color: "#a6a6a6", name: "J 1 Pas de réponse  SMS" },
  "UNREACHABLE":         { label: "🚫 Injoignable", color: "#a8a8a8", name: "Injoignable" },
  "OUT_OF_AREA":         { label: "🗺️ Hors-zone", color: "#db005b", name: "Hors-zone" },
  "CANCELED":            { label: "❌ Annulé", color: "#e0144e", name: "Annulé" },
  "REFUSE":              { label: "🙅 Refusé", color: "#cc003a", name: "Refusé" },
  "SENT_BY_AMANA":       { label: "📨 Expédié par AMANA", color: "#65708f", name: "expédier par AMANA" },
  "RETURN_BY_AMANA":     { label: "↩️ En retour par AMANA", color: "#d4004a", name: "En retour par AMANA" },
  "ERR":                 { label: "⚠️ Numéro Erroné", color: "#969696", name: "Numéro Erroné" },
  "DEUX":                { label: "📵 J 2 Pas Réponse", color: "#a3a3a3", name: "J 2 Pas Réponse" },
  "TROIS":               { label: "📵 J 3 Pas Réponse", color: "#949494", name: "J 3 Pas Réponse" },
  "CANCELED_BY_VENDEUR": { label: "❌ Annulé par Vendeur", color: "#ff0000", name: "Annulé par Vendeur" },
  "CLIENT_INTERESE":     { label: "👍 Client intéressé", color: "#3bb4ff", name: "Client intéressé" },
  "PROGRAMMER":          { label: "🗓️ Programmé", color: "#ed5f00", name: "Programmé" },
  "EN_VOYAGE":           { label: "✈️ En Voyage", color: "#7d7d7d", name: "En Voyage" },
  "RELENCE_NEW_CLIENT":  { label: "🔁 Relancé nouveau client", color: "#9e008e", name: "Relancé nouveau client" },
  "WAIT_RELANCE":        { label: "⏳ Attente de relancer", color: "#830091", name: "Attende de relancer" },
  "BV":                  { label: "📞 Boîte Vocale", color: "#ff9d00", name: "Boite Vocal" },
  "SMMPDR":              { label: "📵 Suivi J1 — Pas de réponse", color: "#dbdbdb", name: "Suivi J 1 — Pas de réponse" },
  "SMMR":                { label: "📅 Reporté (Suivi)", color: "#ff8800", name: "( reporté ) Suivi" },
  "SMMCI":               { label: "👍 Client intéressant (Suivi)", color: "#29a661", name: "Client intéressant – Suivi" },
  "NESMM":               { label: "⚠️ Numéro Erroné (Suivi)", color: "#e80909", name: "(Numéro erroné) – Suivi" },
  "ISMM":                { label: "🚫 Injoignable (Suivi)", color: "#b0b0b0", name: "(Injoignable) – Suivi" },
  "ASMM":                { label: "❌ Annulé (Suivi)", color: "#f02222", name: "(Annulé) – Suivi" },
  "EVSMM":               { label: "✈️ En Voyage (Suivi)", color: "#666666", name: "(En voyage) – Suivi" },
  "CLSMM":               { label: "🔄 Demande de retour", color: "#0050f0", name: "Demande de retour" },
  "RETURN_REQUESTED":    { label: "🔄 Demande de retour", color: "#0050f0", name: "RETURN_REQUESTED" },
  "EN_COURS_RETOUR":     { label: "🚚 En cours de retour", color: "#f97316", name: "En cours de retour" },
  "RECU_PAR_AGENCE":     { label: "🏢 Reçu par agence", color: "#8b5cf6", name: "Reçu par agence" },
  "EXPEDIER_VERS_CLIENT":{ label: "📤 Expédier vers client", color: "#d97706", name: "Expédier vers client" },
  "ENDOMMAGER":          { label: "💥 Endommagé", color: "#ff6bf3", name: "Endommager" },
  "CONF":                { label: "✔️ Confirmé (Suivi)", color: "#58d673", name: "(Confirmé) – Suivi" },
  "SJ2PR":               { label: "📵 Suivi J2 — Pas de réponse", color: "#bfbfbf", name: "(Suivi J2 – Pas de réponse)" },
  "SJ3PR":               { label: "📵 Suivi J3 — Pas de réponse", color: "#969696", name: "(Suivi J3 – Pas de réponse)" },
};

const MABERR_STATUS_LABELS = {};
const MABERR_STATUS_COLORS = {};

// Populate label and color maps for BOTH keys (code AND name)
Object.entries(MABERR_STATUS_MAP).forEach(([code, item]) => {
  MABERR_STATUS_LABELS[code] = item.label;
  MABERR_STATUS_LABELS[item.name] = item.label;
  MABERR_STATUS_LABELS[item.name.trim()] = item.label;

  MABERR_STATUS_COLORS[code] = item.color;
  MABERR_STATUS_COLORS[item.name] = item.color;
  MABERR_STATUS_COLORS[item.name.trim()] = item.color;
});

// Custom additions for Sheet imported labels
MABERR_STATUS_LABELS["Livré"] = "✅ Livré";
MABERR_STATUS_LABELS["En Attente"] = "🆕 En Attente";
MABERR_STATUS_LABELS["En transit"] = "📬 En transit";
MABERR_STATUS_LABELS["Ramassé"] = "📦 Ramassé";
MABERR_STATUS_LABELS["Ramassage en cours"] = "⏳ Ramassage en cours";
MABERR_STATUS_LABELS["En cours de livraison"] = "🚚 En cours de livraison";
MABERR_STATUS_LABELS["Distribué"] = "🏢 Distribué";
MABERR_STATUS_LABELS["Retourné"] = "↩️ Retourné";
MABERR_STATUS_LABELS["Annulé"] = "❌ Annulé";
MABERR_STATUS_LABELS["Refusé"] = "🙅 Refusé";
MABERR_STATUS_LABELS["Reporté"] = "📅 Reporté";
MABERR_STATUS_LABELS["Pas de reponse 1"] = "📵 Pas de réponse 1";
MABERR_STATUS_LABELS["Pas de reponse 2"] = "📵 Pas de réponse 2";
MABERR_STATUS_LABELS["Pas de reponse 3"] = "📵 Pas de réponse 3";

MABERR_STATUS_COLORS["Livré"] = "#00fa00";
MABERR_STATUS_COLORS["En Attente"] = "#1662ff";
MABERR_STATUS_COLORS["En transit"] = "#0000ff";
MABERR_STATUS_COLORS["Ramassé"] = "#90ee90";
MABERR_STATUS_COLORS["Ramassage en cours"] = "#ffa500";
MABERR_STATUS_COLORS["En cours de livraison"] = "#28ff8b";
MABERR_STATUS_COLORS["Distribué"] = "#006400";
MABERR_STATUS_COLORS["Retourné"] = "#db0000";
MABERR_STATUS_COLORS["Annulé"] = "#ef0000";
MABERR_STATUS_COLORS["Refusé"] = "#e40000";
MABERR_STATUS_COLORS["Reporté"] = "#ff5300";
MABERR_STATUS_COLORS["Pas de reponse 1"] = "#f1f000";
MABERR_STATUS_COLORS["Pas de reponse 2"] = "#3a88fe";
MABERR_STATUS_COLORS["Pas de reponse 3"] = "#0042aa";

function normalizeMaberrStatus(statusStr) {
  if (!statusStr) return 'NEW_PARCEL';
  const str = String(statusStr).trim();
  const upper = str.toUpperCase();

  const exactCodes = [
    'NEW_PARCEL', 'WAITING_PICKUP', 'PICKED_UP', 'SENT', 'RECEIVED',
    'DISTRIBUTION', 'IN_PROGRESS', 'RETURNED', 'RECU_PAR_CLIENT', 'DELIVERED', 'POSTPONED',
    'NOANSWER', 'DEUX', 'TROIS', 'UNREACHABLE', 'OUT_OF_AREA', 'CANCELED',
    'REFUSE', 'SENT_BY_AMANA', 'RETURN_BY_AMANA', 'ERR', 'CANCELED_BY_VENDEUR',
    'CLIENT_INTERESE', 'PROGRAMMER', 'EN_VOYAGE', 'RELENCE_NEW_CLIENT',
    'WAIT_RELANCE', 'BV', 'SMMPDR', 'SMMR', 'SMMCI', 'NESMM', 'ISMM',
    'ASMM', 'EVSMM', 'CLSMM', 'RETURN_REQUESTED', 'EN_COURS_RETOUR', 'RECU_PAR_AGENCE', 'EXPEDIER_VERS_CLIENT', 'ENDOMMAGER', 'CONF', 'SJ2PR', 'SJ3PR'
  ];
  if (exactCodes.includes(upper)) return upper;
  if (upper === 'CANCELLED') return 'CANCELED';
  if (upper === 'NO_ANSWER') return 'NOANSWER';
  if (upper === 'RELAUNCH') return 'RELENCE_NEW_CLIENT';

  // Pas de réponse variations (J1 / J2 / J3)
  if (str.includes('Pas de réponse') || str.includes('Pas Réponse') || str.includes('pas de reponse') || str.includes('Pas de reponse')) {
    if (str.includes('3') || upper.includes('J3') || upper.includes('TROIS') || upper.includes('SJ3PR')) return 'TROIS';
    if (str.includes('2') || upper.includes('J2') || upper.includes('DEUX') || upper.includes('SJ2PR')) return 'DEUX';
    return 'NOANSWER';
  }

  // "Reçu par client" = colis retourné et remis physiquement au vendeur (retour au stock!)
  if (/re[çc]u par client/i.test(str)) return 'RECU_PAR_CLIENT';

  // "Expédier vers client" = colis retour expédié vers l'expéditeur (en attente confirmation manuelle)
  if (/exp[ée]di[ée]r?\s+vers\s+client/i.test(str)) return 'EXPEDIER_VERS_CLIENT';

  // "Reçu par agence" = colis retour reçu à l'agence
  if (/re[çc]u par agence/i.test(str)) return 'RECU_PAR_AGENCE';

  // Demande de retour / RETURN_REQUESTED / En cours de retour / Retour & Relancer = toujours DEHORS (Sortie)
  if (/return_requested|demande de retour/i.test(str)) return 'RETURN_REQUESTED';
  if (/en cours de retour|retour\s*&\s*relancer|retour en cours/i.test(str)) return 'EN_COURS_RETOUR';

  // Livré
  if (str.includes('Livré') || str.includes('Livre')) return 'DELIVERED';

  // Reporté
  if (str.includes('Reporté') || str.includes('reporté') || str.includes('Reporte')) return 'POSTPONED';

  // Retourné final (sans "en cours" ni "demande")
  if (str.includes('Retourné') || str.includes('retourné') || /^retour$/i.test(str)) return 'RETURNED';

  // Expédier vers agence
  if (/exp[ée]di[ée]r?\s+vers\s+agence/i.test(str)) return 'RECEIVED';

  // En cours de livraison / Distribution
  if (str.includes('En cours de livraison') || str.includes('Distribution') || str.includes('DISTRIBUTION')) return 'DISTRIBUTION';

  // En transit
  if (str.includes('En transit') || str.includes('transit')) return 'SENT';

  // Ramassé
  if (str.includes('Ramassé') || str.includes('ramasse')) return 'PICKED_UP';

  // Ramassage en cours
  if (str.includes('Ramassage')) return 'WAITING_PICKUP';

  // Distribué / Reçu par agence
  if (str.includes('Distribué') || str.includes('Reçu par agence')) return 'RECEIVED';

  // Annulé
  if (str.includes('Annulé') || str.includes('annule')) return 'CANCELED';

  // Refusé
  if (str.includes('Refusé') || str.includes('refuse')) return 'REFUSE';

  // Injoignable
  if (str.includes('Injoignable') || str.includes('injoignable')) return 'UNREACHABLE';

  // Numéro erroné
  if (str.includes('Erroné') || str.includes('erroné') || str.includes('Erron')) return 'ERR';

  // Boite vocale
  if (str.includes('Vocal') || str.includes('vocal')) return 'BV';

  return str;
}

function formatStatus(statusStr) {
  if (!statusStr) return { code: "NEW_PARCEL", label: "🆕 En Attente", color: "#1662ff" };
  const str = String(statusStr).trim();
  const normalized = normalizeMaberrStatus(str);
  const label = MABERR_STATUS_LABELS[str] || MABERR_STATUS_LABELS[normalized] || str;
  const color = MABERR_STATUS_COLORS[str] || MABERR_STATUS_COLORS[normalized] || "#64748b";
  return { code: normalized, label, color };
}

const FINAL_STATUSES = ["DELIVERED", "RECU_PAR_CLIENT", "CANCELED_BY_VENDEUR", "Livré", "Reçu par client"];

// ─── WhatsApp Auto-Messages par statut Maberr ──────────────────
// Variables disponibles: {nom}, {produit}, {code}, {ville}, {prix}
const MABERR_STATUS_MESSAGES = {
  "NEW_PARCEL": "Salam {nom} 👋\nLa commande dyalk *{produit}* t-enregistrat b njah! 📦\nCode de suivi: *{code}*\nMontant: *{prix} DH*\nGhadi n3lmoк mlli trma f livraison nchallah!",

  "WAITING_PICKUP": "Salam {nom} 👋\nLa commande dyalk *{produit}* daba f attente dyal ramassage.\nGhadi nkhabrok mlli itrama! 📦",

  "PICKED_UP": "Salam {nom} 👋\nLa commande dyalk *{produit}* tramaat! 📦\nDaba ghadi tbda tri9ha lik l *{ville}* nchallah f a9rab wa9t! 🚚",

  "SENT": "Salam {nom} 👋\nLa commande dyalk *{produit}* daba f transit 📬\nF tri9ha lik l *{ville}*. Ghadi toselk 9riba nchallah!",

  "RECEIVED": "Salam {nom} 👋\nLa commande dyalk *{produit}* weslat l centre de distribution dyal *{ville}* 🏢\nGhadi tjik f les prochaines heures nchallah!",

  "DISTRIBUTION": "Salam {nom} 👋\nLa commande dyalk *{produit}* daba f tri9 lik lyouma! 🚚\nKhelli telephon dyalk allumé bach livreur i9dr iwselk 📱\nMontant: *{prix} DH*",

  "IN_PROGRESS": "Salam {nom} 👋\nLa commande dyalk *{produit}* en cours de traitement 🔄\nGhadi nkhabrok b kol jdid!",

  "DELIVERED": "Salam {nom} 🎉\nLa commande dyalk *{produit}* tweslat b njah! ✅\nChokran 3la thi9a dyalk! Ila 3jbok l produit, matnsach t-partagi m3a s7abk 🙏❤️",

  "POSTPONED": "Salam {nom} 👋\nLivraison dyal *{produit}* t-reportat l youm akhor 📅\nMa t9al9ch, ghadi n3awdo njiwk nchallah 9riba!",

  "NOANSWER": "Salam {nom} 👋\nLivreur dyalna hawl iwselk *{produit}* walakin ma l9akch 📵\n3afak jawb telephon dyalk mlli y3awd y-etslo bik bach nweslok la commande! 🙏",

  "UNREACHABLE": "Salam {nom} 👋\nMa 9drnach nosel lik b *{produit}* 🚫\n3afak etslo bina wla jawb telephon dyalk bach nweslok la commande f a9rab wa9t!",

  "DEUX": "Salam {nom} 👋\nHad mra tania lli livreur hawl iwselk *{produit}* w ma l9akch 📵\n3afak jawb telephon dyalk daba bach ma trj3ch la commande! ⚠️",

  "TROIS": "Salam {nom} 👋\n⚠️ Had mra 3 lli ma 9drnach nosel lik b *{produit}*!\nIla ma jawbtich, la commande ghadi trj3. 3afak etslo bina daba! 🙏",

  "RETURNED": "Salam {nom} 👋\nLa commande dyalk *{produit}* rj3at ↩️\nIla bghiti t3awed tcommandi wla 3ndk chi sou2al, etslo bina! 📞",

  "CANCELED": "Salam {nom} 👋\nLa commande dyalk *{produit}* t-annulat ❌\nIla bghiti t3awed tcommandi, mrhba bik! 🙏",

  "REFUSE": "Salam {nom} 👋\nLa commande dyalk *{produit}* t-refusat 🙅\nIla kayn chi mochkil wla bghiti tbdlha, etslo bina!",

  "OUT_OF_AREA": "Salam {nom} 👋\nLil2asaf, *{ville}* hors zone de livraison daba 🗺️\nGhadi nhawlo nl9aw lik solution! Etslo bina.",

  "PROGRAMMER": "Salam {nom} 👋\nLivraison dyal *{produit}* t-programmat 🗓️\nGhadi njiwk f maw3id li ttprogramma nchallah!",

  "CLIENT_INTERESE": "Salam {nom} 👋\nChokran 3la l'intérêt dyalk f *{produit}* 👍\nGhadi nkhabrok mlli tkoun disponible l livraison!",

  "BV": "Salam {nom} 👋\nHawlna n-etslo bik 3la *{produit}* walakin telephon dyalk 3la boite vocale 📞\n3afak 3awd etslo bina wla jawb telephon dyalk!",

  "ERR": "Salam {nom} 👋\nNuméro dyal telephon li 3tina 3la *{produit}* fih mochkil ⚠️\n3afak sifet lina numéro s7i7 bach nweslok la commande!",

  "CONF": "Salam {nom} 👋\nLa commande dyalk *{produit}* t-confirmat! ✔️\nMontant: *{prix} DH* — ghadi toselk l *{ville}* nchallah 9riba!",

  "ENDOMMAGER": "Salam {nom} 👋\nLil2asaf, *{produit}* t-endommageat f transport 💥\nGhadi nhawlo nrsl lik wahda jdida nchallah!",

  "EN_VOYAGE": "Salam {nom} 👋\nLa commande dyalk *{produit}* daba en voyage l *{ville}* ✈️\nGhadi toselk 9riba nchallah!",

  // Suivi Maberr statuses
  "SMMPDR": "Salam {nom} 👋\nEquipe de suivi dyalna hawlat twselk *{produit}* w ma l9atch jawab 📵\n3afak jawb telephon dyalk! 🙏",

  "SMMR": "Salam {nom} 👋\nLivraison dyal *{produit}* t-reportat 📅\nGhadi n3awdo njiwk 9riba nchallah!",

  "SMMCI": "Salam {nom} 👋\nChokran 3la l'intérêt dyalk! 👍 Ghadi nweslok *{produit}* f a9rab wa9t!",

  "SJ2PR": "Salam {nom} 👋\n⚠️ Mra tania lli equipe de suivi ma l9atch jawab mnk 3la *{produit}*\nJawb telephon dyalk 3afak bach ma trj3ch la commande!",

  "SJ3PR": "Salam {nom} 👋\n⚠️ Had akhir tentative bach nweslok *{produit}*!\nIla ma jawbtich, la commande ghadi trj3. Jawb daba! 🙏",
};

const SORTIE_STATUS_KEYWORDS = [
  "Ramassage en cours", "Ramassé", "En transit", "Distribué",
  "En cours de livraison", "En action", "Reporté", "Pas de réponse",
  "Injoignable", "Hors-zone", "2ème jour", "3ème jour", "Expédié par AMANA",
  "En retour par AMANA", "Client intéressé", "Programmé", "En Voyage",
  "Relancé", "Attente de relancer", "Boîte Vocale", "Endommagé", "Confirmé",
  "NEW_PARCEL", "WAITING_PICKUP", "PICKED_UP", "SENT", "RECEIVED", "DISTRIBUTION", "IN_PROGRESS"
];

// All 604 Maberr delivery cities
const MABERR_CITIES = [
  "Ain Attig", "Mers El Kheir", "Sale", "Tamesna", "Temara", "Sala El Jadida",
  "Bassatine El Menzeh", "Dar Essalam", "Zaer", "Skhirat", "Agadir", "Ain Aouda",
  "Ait Melloul", "Beni Mellal", "Benslimane", "Berrechid", "Bni yakhlef", "Bouznika",
  "Casablanca", "El jadida", "Essaouira", "Fes", "Inzegane", "Kenitra", "Marrakech",
  "Meknès", "Nador", "Oulad Azzouz", "Safi", "Tamaris", "Tanger", "Tikiwin", "Oujda",
  "Afourar", "Afra", "Agourai", "Ain chkaf", "Ait Amira", "Aït Ishaq", "Aknoul",
  "Al Hoceima", "Anza", "Assilah", "Azrou", "Bab Berred", "Bejaad", "Benguerir",
  "Beni Ayat", "Berkan", "Biougra", "Bouarg", "Boufakrane", "Boujniba", "Bradia",
  "Cabo Negro", "Chefchaouen", "Chichaoua", "Chtouka", "Dar Ould Zidouh", "Dcheira El Jihadia",
  "Douar Lahna", "Drarga", "Echemmaia", "El Gara", "El Hajeb", "El Kelaa Des Sraghna",
  "El Mansouria", "El-afak", "Foum Oudi", "Ghazoua essaouira", "Guercif", "Had Boumoussa",
  "Had Soualem - CASABLANCA", "Haj Kaddour", "Harhoura", "Ifran", "Ighrem Laalam",
  "Jaadar", "Jebila", "Kasba Tadla", "Khandagour", "Khemis Des Zemamra", "Khemisset",
  "Khenifra", "Khouribga", "Ksar El Kebir", "Laarache", "Laattaouia", "Laayoune ( Ljanob )",
  "Leqliaa", "Loudaya", "Madagh", "Martil", "Mehdia", "Moulay Abdellah", "Moulay Idriss zerhouni",
  "Moulay Yâcoub", "Mrirt", "Nouacer - CASABLANCA", "Oulad Ali", "Ouaouizeght", "Ouarzazate",
  "Oued Amlil", "Oued Zem", "Ouislane", "Oulad Ayad", "Oulad M'barek", "Oulad Tayeb",
  "Oulad Teima", "Oulad Yaich", "Oulad Youssef", "Oulad Zmam", "Oulmès",
  "Ras El Ma - Cap de l'eau", "Rencon", "Sahla", "Saidia", "Saiss", "Sebt Gzoula",
  "Selouane", "Settat", "Sidi Aïssa", "Sidi Bennour", "Sidi Bouknadel", "Sidi bou zid Chichaoua",
  "Sidi Hrazem", "Sidi Jaber", "Sidi rahal", "Essaouira Guedima", "Souk Sebt", "Tagzirt",
  "Tahanaout", "Tamansourt", "Tamellalt", "Tarast", "Taroudant", "Taza", "Temsia", "Tetouan",
  "Tiflet", "Tighassaline", "Timoulilt", "Tiznit", "Tlat Bouguedra", "Tssoultante", "Youssoufia",
  "Zaouiat Cheikh", "Zeghanghane", "Mohammedia", "Azemmour", "Aguelmous", "Ain Harrouda",
  "Ben Ahmed", "Beni Ensar", "Bouskoura - CASABLANCA", "Chellalat Mohammedia", "Dar Bouaza",
  "Deroua", "Errahma- CASABLANCA", "Fnideq", "Guelmim", "Mdiq", "Mediouna", "SIDI KACEM",
  "Tit Melil", "Agds", "Agouidir", "Ahfir", "Aïn Erreggada", "Ain Leuh", "Ain Taoujdate",
  "Aïn-Béni-Mathar", "Ain-Cheggag", "Ait Aiaaza", "Ait Aissa Ou Brahim", "Ait hadi",
  "Ait ourir", "Ait Sedrate Sahl Gharbia", "Aït Tarzout", "Ait-Kamara", "Ajdir taza",
  "Aklim", "Al Aaroui", "Alnif", "Aoufous", "Aoulouz", "Arfoud", "Assahrij", "Ayt Ihya",
  "Azilal", "Bab Taza", "Belfaa", "Ben Taieb", "Beni Chiker", "Beni Drar", "Beni Sidal Jbel",
  "Bni Bouayach", "Bni Hadifa", "Bouaboud", "Bouarfa", "Boudinar", "Boughriba", "Boujdour",
  "Boukidaren", "Boulman FES", "Boumalen dades", "Boumia", "Boured", "Chwiter", "Dakhla",
  "Dar-El Kebdani", "Demnate", "Driouch", "Laayoune Charkia", "El Kebab", "El Ksiba",
  "ErRich", "Errachidia", "Essemara", "farkhana", "Figuig", "Fquih Ben Salah", "Goulmima",
  "Gueznaia", "Ighoud", "Imintanout", "Imouzzer du Kandar", "Imzouren", "Issaguen", "Jerada",
  "Kariat Arekmane", "Kelaat MGouna", "Khenichet", "Lagfifat", "Loulad", "Massa",
  "Mechra Bel Ksiri", "Merzouga", "Midar", "Midelt", "Missour", "Moulay Bousselham",
  "Ouazzane", "Oued law", "Oulad Berhil", "Ourika", "Rissani", "Sakia El hamra",
  "Sebt El Guerdane", "Sebt Oulad Nemma", "Sefrou", "Sid L'Mokhtar", "Sidi Addi",
  "Sidi Allal Tazi", "Sidi Bibi", "Sidi chiker", "Sidi Hssain", "Sidi Ifni", "Sidi Kacem",
  "Sidi Moussa", "SIDI SLIMAN", "Sidi Slimane", "Sidi Yahya El Gharb", "Skhinate", "Skoura",
  "Souihla", "Souk El Arbaa Du Gharb", "Tafersit", "Taghazout", "Tahla", "Taliouine",
  "Tameslouht", "Tamraght", "Tamsamane", "TanTan", "Taourirt Oujda", "Targuist", "Taznakht",
  "Telat Azlaf", "Tendrara", "Tinejdad", "Tinghir", "Tizi Ouasli", "Tiztoutine", "Touima",
  "Zagoura", "Zaida", "Zaio", "RABAT", "AZLA", "AMSA", "BOUZEGHLAL", "MELLALYENE",
  "SMIR MARINA", "JAWHARA", "KSAR SGHIR", "ASILAH", "JORF EL MELHA", "ZOUMI", "BRIKCHA",
  "SIDI REDOUANE", "MASMOUDA", "Taounate", "Dayet aoua", "tissa", "ain aicha", "Outat el haj",
  "Ain mediouna", "hamria meknes", "oued jadida", "mhaya", "Ain tawjtat", "Weslan (meknes)",
  "Mejjat (meknes)", "ait ouallal", "ain chekef", "oulad taib", "molay yaakoub", "Ourtzagh",
  "Bninsar", "Kechadiya", "IHDADEN", "ARIMAM", "IAALATAN", "BOUAARG", "TEMSAMAN",
  "Bouanane", "BENI TAJJIT", "Naaima", "TADDART", "Boumalne Dadès", "Imghrane",
  "MHamid El Ghizlane", "agdz", "ADOUZ", "BOULANOUARE", "Tachrafat", "hattane", "foum jemaa",
  "Bin el ouidane", "ouzoud", "Tata", "Tafraoute", "Haouzia", "Bir Jdid", "Sidi yahia zear",
  "Lalla Takerkoust", "Zag", "Sebaa aioun", "Tamanar", "ARBAWA", "azro", "Boudenib",
  "stehat", "Houara", "Tarfaya", "Oulad moussa béni Mellal", "Rommani", "Asni",
  "Oulad Abbou", "SOUK SEBT OULED NEMMA", "Sidi Allal Bahraoui", "Mghila beni mellal",
  "Maaziz", "Sidi El Ayedi", "Sidi El Abed", "Birkouate", "SidI Taibi", "Aghbalou midelt",
  "Jorf Lasfar", "Oulad fraj", "Chouiter Marrakech", "EL KAMOUNI", "Mirleft", "Amzmiz",
  "Guigou Boulemane", "AZMOUR", "El Aarjate", "Smimou", "Sidi Ismail", "Sidi Ali Ben Hamdouche",
  "Sidi bouothmane Rhamna", "Oued Jdida", "Ain dorij", "capo negro", "KABILA", "SMIR BAHIA",
  "BEACH MARINA", "BELYOUNECH", "RESTINGA", "COLINA SMIR", "BADRIOUIYENE", "ACHAKKAR",
  "MALABATA", "MGHOGHA", "Khamis M'Diq", "Akchour", "Oued Laou", "Targha", "BOUKIDARN",
  "IMZOREN", "Dlalha", "Ouled Oujih", "Lalla Mimouna", "Dar Gueddari", "Riad Salam",
  "Fkih ben salah", "Ait Tislit", "Ain Elghazi Ali", "Aourir Beni mellal", "Oulad Mrah",
  "Sidi Aissa Ben Ali", "Oulad Mbarek", "Timoulilte", "Dar Oulad Zidouh", "Laayayta Oulad Gnaou",
  "Laajana", "Oulad Ali Loued", "Had Lbradia", "Oulad Ayad Souk Sebt", "LA ZONE INDUSTRIELLE (BM)",
  "Lakraza Ouled Said", "El Bazzaza", "Oulad Said Louad", "Faryata", "Ouaoumana", "Tagzert",
  "Ikhoureba", "Foum Zaouia", "Tanougha", "Foum El Anser", "Bir Mezoui", "Tanant", "Foum Jamaa",
  "Inezgane", "Tadart Anza", "Sidi Moussa Ben Ali", "Mazagan beach", "Oulad Amrane", "Sidi Abed",
  "Oulad Ghanem", "Zaouiet Sidi Ismail", "Oulad Frej", "Oulad Si Bouhya", "Arba Aounate",
  "Had El Aounate", "Bni Hlal", "Commune Rurale M'tal", "Sebt Lamaarif", "Touilaate", "Chemaia",
  "Jemaa Shaim", "Lgharbia", "Et Thine Riate", "Tidzi", "Had Draa", "Tafetachte", "Aquermoud",
  "Ounagha", "Korimate", "Talmest", "Sidi Kaouki", "El Brouge", "sidi hejjaJ (casa)", "Guisser",
  "benhmad", "Sidi el Aïdi", "Dar Chaffai", "Kariat ba mohamed", "Douar berrahmoun Temara",
  "Ait Izza", "Skhour Rehamna", "Tnine des Ras Tbouda", "Timahdite", "Azrou ait melloul",
  "Ain bni mathar", "Bni oukil", "Ain Reggada", "Ihaddadene", "Ghassi", "kansara", "wlad daoud",
  "wlad Azam", "Bouaadl", "Thar Es souk", "Mernisa", "Bouhouda", "Bani Walid", "Zrizer",
  "Khlalfa", "Hajria", "Sidi Mokhfi", "Galaz", "Ghafsai", "Kantina", "Sebt Jahjouh", "Ait Yaazem",
  "Limouna meknes", "Ain Karma", "Sidi Ali", "Tiddas", "Talssinte", "El Ouatia", "Talat NYaaqoub",
  "Laouamra", "ASSA", "HadKourt", "El kbab", "Awrir", "bouderbala EL HAJEB", "Ouled Saleh",
  "IMOUZER", "Lagouassem", "Seba Ayoun", "Assoul", "teroual", "Sidi Mokhtar", "Lahraouyine- CASABLANCA",
  "Ahermoumou", "Beni ahmed ( chaouin )", "ain sbit", "Jamaa houderran", "Bouizakarne", "Ikkaouen",
  "Ain Defali", "Mhaya", "Foum zguid", "Majjat [ chichaoua ]", "Marsa Playa", "Khemis sahel",
  "tiggane", "Sidi Allal Bahraoui khemisset", "ajdir houcima", "Boujad", "bni oulid", "Tarfayaa",
  "Taddart Guercif", "Taourirt AGADIR", "Souk sebt ben sassi", "El Menzel SEFROU", "Dar El Kebdani",
  "Tagadirt", "belaaguid", "Rbat lkhir fes", "El Jebha", "Moulay Bouazza", "Sidi Abdellah Ghiat",
  "Imi Ouaddar", "Had bouhssoussen BNML", "Aghbalou nserdane", "Ain Lahcen", "ait ishaq",
  "TNIN CHTOUKA", "Ain Allah", "Douar Zemrane", "Anzal", "AMERZGANE", "AIT BEN HDOU", "TIMDLINE",
  "AGOUIM", "TIDILI", "IGHREM NOGDAL", "AIT ZINEB", "TABONT", "TAZARINE", "NKOB", "TAMZMOUTE",
  "TINZOULINE", "TAGOUNITE", "TAMGROUTE", "Setti-Fatma", "Tamallalt", "Mejjat (MARRAKECH )",
  "Agafay", "El Ouidane Marrakech", "Oulad Hassoune", "Sidi Zouine", "Mzoudia", "Ouled Yahia",
  "Ijjoukak", "Ouirgane", "Ras El Ain", "Al baraka", "chrifia", "Zouite ait baamran", "Itzer",
  "Had bradia beni mellal", "Ait Baha", "imsouane", "El Brouj", "Messawerr Rasso", "Bni hassane",
  "Ezzhiliga", "Dowar Tikni", "Tizi Nisly", "Ait Mohamed", "AGHBALA", "Berkane",
  "Sidi Rahal Kelaat Sraghna", "Sidi hejjaj (Settat)", "BZOU", "tlat loulad fini", "Oualidia", "Ait attab"
];

module.exports = {
  MABERR_STATUS_MAP,
  MABERR_STATUS_LABELS,
  MABERR_STATUS_COLORS,
  MABERR_STATUS_MESSAGES,
  normalizeMaberrStatus,
  formatStatus,
  FINAL_STATUSES,
  SORTIE_STATUS_KEYWORDS,
  MABERR_CITIES
};
