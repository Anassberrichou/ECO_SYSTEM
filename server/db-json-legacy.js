const fs = require('fs');
const path = require('path');
const { SORTIE_STATUS_KEYWORDS } = require('./constants');

const DB_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DB_DIR, 'db.json');

function parseItemTimeToSort(item) {
  if (!item) return 0;
  // 1. Check date field first so true business date takes precedence over bulk import timestamps
  if (item.date) {
    const str = String(item.date).trim();
    const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (dmyMatch) {
      const day = String(dmyMatch[1]).padStart(2, '0');
      const month = String(dmyMatch[2]).padStart(2, '0');
      const year = dmyMatch[3];
      const t = new Date(`${year}-${month}-${day}T00:00:00`).getTime();
      if (!isNaN(t)) {
        // If there is also a time on createdAt, add time-of-day offset
        if (item.createdAt) {
          const cd = new Date(item.createdAt);
          if (!isNaN(cd.getTime())) {
            const timeOfDay = (cd.getHours() * 3600 + cd.getMinutes() * 60 + cd.getSeconds()) * 1000 + cd.getMilliseconds();
            return t + timeOfDay;
          }
        }
        return t;
      }
    }
    const t = new Date(str).getTime();
    if (!isNaN(t)) return t;
  }
  // 2. Fallback to createdAt if date is missing
  if (item.createdAt) {
    const t = new Date(item.createdAt).getTime();
    if (!isNaN(t) && t > 0) return t;
  }
  return 0;
}

// Initial seed data with authentic Moroccan COD products & settings
const INITIAL_DATA = {
  settings: {
    maberrApiToken: "7c3a6688ae732d624428e697925dd3867e1fc67eedd4b2a7b35ab9b216484f89",
    maberrBaseUrl: "https://maberr.ma/apiclient",
    greenApiInstanceId: "710722682011",
    greenApiToken: "8f517026fa5246aea110a8780abc5c6276a24c8f3c0141dfa9",
    autoSyncMaberr: true,
    syncIntervalMinutes: 60,
    whatsappTemplates: {
      "Pas de reponse 1": "Salam {nom}, 3andna commande dyalek ({produit}) mazal mab9atch confirmé. Momkin tjawbna bach nkamlo l'livraison? Chokran 🙏",
      "Pas de reponse 2": "Salam {nom}, hada 2ème rappel bach nkonfirmiw commande dyalek ({produit}). Ila mabghitich, 3afak 3lemna bach nlghiwha.",
      "Pas de reponse 3": "Salam {nom}, hada akhir rappel dyal commande ({produit}). Ila matjawabnach, ghadi ntlgho commande automatiquement.",
      "Commande Validee": "Salam {nom}, commande dyalek ({produit}) tvalidat o hiya db f tri9 m3a livreur Maberr. Numéro de suivi: {code}. Chokran bzaf!",
    },
    // Frais financiers par défaut (Maroc COD)
    fraisLivraisonLivre: 38,
    fraisLivraisonRetour: 15,
    coutEmballage: 5,
  },
  blacklist: [
    { id: "bl_1", telephone: "0600112233", nom: "Hassan B.", motif: "Refus systématique à la livraison (3 colis)", date: "2026-09-10" },
    { id: "bl_2", telephone: "0699887766", nom: "Client Test Faux", motif: "Faux numéro / Adresse inexistante", date: "2026-09-20" }
  ],
  expenses: [
    { id: "exp_1", date: "2026-10-01", type: "ADS", source: "Facebook Ads", montant: 2500, description: "Campagne ASICS & Jordan", produit: "Asics Gel Kayano 14" },
    { id: "exp_2", date: "2026-10-05", type: "ADS", source: "TikTok Ads", montant: 1800, description: "Campagne Smartwatch Ultra", produit: "Montre Smartwatch Ultra" },
    { id: "exp_3", date: "2026-10-02", type: "PACKAGING", source: "Cartons & Scotch", montant: 450, description: "500 boîtes d'expédition" },
    { id: "exp_4", date: "2026-10-01", type: "AUTRE", source: "Outils & Logiciels", montant: 300, description: "Abonnement Green API & Serveur" }
  ],
  team: [
    { id: "agent_1", nom: "Fatima Ezzahra", role: "Confirmation", telephone: "0661234567", statut: "Actif" },
    { id: "agent_2", nom: "Yassine El Amrani", role: "Confirmation", telephone: "0662345678", statut: "Actif" },
    { id: "agent_3", nom: "Karim Tazi", role: "Livraison", telephone: "0663456789", statut: "Actif" },
  ],
  inventory: [
    { id: "inv_1", produit: "Asics Gel Kayano 14", variante: "Noir 42", stockInitial: 25, prixVente: 450, coutAchat: 220 },
    { id: "inv_2", produit: "Asics Gel Kayano 14", variante: "Blanc 41", stockInitial: 18, prixVente: 450, coutAchat: 220 },
    { id: "inv_3", produit: "Asics Gel Kayano 14", variante: "Gris 43", stockInitial: 12, prixVente: 450, coutAchat: 220 },
    { id: "inv_4", produit: "Air Jordan 4 Retro", variante: "Military Black 42", stockInitial: 15, prixVente: 520, coutAchat: 260 },
    { id: "inv_5", produit: "Air Jordan 4 Retro", variante: "White Cement 43", stockInitial: 8, prixVente: 520, coutAchat: 260 },
    { id: "inv_6", produit: "Montre Smartwatch Ultra", variante: "Orange", stockInitial: 4, prixVente: 299, coutAchat: 130 },
  ],
  products: [
    {
      id: "prod_1",
      nom: "Sneaker Viper Pro",
      sku: "VIPER-PRO-01",
      categorie: "Sneakers",
      marque: "Viper",
      description: "Sneaker haut de gamme spécialement conçue pour le marché marocain. Cuir respirant, semelle amortissante.",
      prixAchat: 200,
      prixVente: 490,
      statut: "Actif",
      imagePrincipale: "https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&w=600&q=80",
      images: [
        "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=600&q=80"
      ],
      createdAt: "2026-05-15T09:00:00.000Z",
      updatedAt: "2026-10-08T14:30:00.000Z",
      couleurs: ["Noir", "Blanc"],
      tailles: ["36", "37", "38", "39", "40", "41"],
      variantes: [
        { couleur: "Noir", taille: "36", stock: 2, sku: "VIPER-NOIR-36" },
        { couleur: "Noir", taille: "37", stock: 4, sku: "VIPER-NOIR-37" },
        { couleur: "Noir", taille: "38", stock: 5, sku: "VIPER-NOIR-38" },
        { couleur: "Noir", taille: "39", stock: 3, sku: "VIPER-NOIR-39" },
        { couleur: "Noir", taille: "40", stock: 6, sku: "VIPER-NOIR-40" },
        { couleur: "Noir", taille: "41", stock: 4, sku: "VIPER-NOIR-41" },
        { couleur: "Blanc", taille: "36", stock: 1, sku: "VIPER-BLANC-36" },
        { couleur: "Blanc", taille: "37", stock: 3, sku: "VIPER-BLANC-37" },
        { couleur: "Blanc", taille: "38", stock: 2, sku: "VIPER-BLANC-38" }
      ]
    },
    {
      id: "prod_2",
      nom: "Asics Gel Kayano 14",
      sku: "ASICS-GK-14",
      categorie: "Running",
      marque: "Asics",
      description: "Modèle iconique de chez Asics avec technologie GEL intégrée.",
      prixAchat: 220,
      prixVente: 450,
      statut: "Actif",
      imagePrincipale: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=600&q=80",
      images: [],
      createdAt: "2026-04-01T10:00:00.000Z",
      updatedAt: "2026-10-08T12:00:00.000Z",
      couleurs: ["Noir", "Blanc", "Gris"],
      tailles: ["40", "41", "42", "43"],
      variantes: [
        { couleur: "Noir", taille: "40", stock: 5, sku: "ASICS-BLK-40" },
        { couleur: "Noir", taille: "41", stock: 8, sku: "ASICS-BLK-41" },
        { couleur: "Noir", taille: "42", stock: 12, sku: "ASICS-BLK-42" },
        { couleur: "Blanc", taille: "41", stock: 10, sku: "ASICS-WHT-41" },
        { couleur: "Blanc", taille: "42", stock: 8, sku: "ASICS-WHT-42" },
        { couleur: "Gris", taille: "43", stock: 12, sku: "ASICS-GRY-43" }
      ]
    },
    {
      id: "prod_3",
      nom: "Air Jordan 4 Retro",
      sku: "AJ4-RETRO",
      categorie: "Basketball",
      marque: "Nike",
      description: "Baskets montantes Jordan 4 Retro avec finition cuir premium.",
      prixAchat: 260,
      prixVente: 520,
      statut: "Actif",
      imagePrincipale: "https://images.unsplash.com/photo-1584735935682-2f2b69dff9d2?auto=format&fit=crop&w=600&q=80",
      images: [],
      createdAt: "2026-06-10T14:00:00.000Z",
      updatedAt: "2026-10-08T10:00:00.000Z",
      couleurs: ["Military Black", "White Cement"],
      tailles: ["42", "43"],
      variantes: [
        { couleur: "Military Black", taille: "42", stock: 15, sku: "AJ4-MB-42" },
        { couleur: "White Cement", taille: "43", stock: 8, sku: "AJ4-WC-43" }
      ]
    },
    {
      id: "prod_4",
      nom: "Montre Smartwatch Ultra",
      sku: "SMART-ULTRA-01",
      categorie: "Accessoires",
      marque: "SmartTech",
      description: "Montre connectée étanche avec écran AMOLED et suivi sportif.",
      prixAchat: 130,
      prixVente: 299,
      statut: "Inactif",
      imagePrincipale: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=600&q=80",
      images: [],
      createdAt: "2026-07-01T08:00:00.000Z",
      updatedAt: "2026-10-08T09:00:00.000Z",
      couleurs: ["Orange"],
      tailles: ["Unique"],
      variantes: [
        { couleur: "Orange", taille: "Unique", stock: 4, sku: "SMART-ORANGE" }
      ]
    }
  ],
  leads: [
    {
      id: "lead_101",
      date: new Date().toISOString().split('T')[0],
      nom: "Mehdi Benjelloun",
      telephone: "0612345678",
      produit: "Asics Gel Kayano 14",
      variante: "Noir 42",
      quantite: 1,
      prix: 450,
      ville: "Casablanca",
      adresse: "Maarif, Rue Jura n° 14",
      commentaire: "Client joignable après 17h",
      source: "Facebook",
      agent: "Fatima Ezzahra",
      confirmation: "Pas de reponse 1",
      createdAt: new Date(Date.now() - 3600000).toISOString()
    },
    {
      id: "lead_102",
      date: new Date().toISOString().split('T')[0],
      nom: "Soukaina Alaoui",
      telephone: "0677889900",
      produit: "Air Jordan 4 Retro",
      variante: "Military Black 42",
      quantite: 1,
      prix: 520,
      ville: "Rabat",
      adresse: "Agdal, Av. Fal Ould Oumeir",
      commentaire: "Demande confirmation livraison samedi",
      source: "WhatsApp",
      agent: "Yassine El Amrani",
      confirmation: "Réserve",
      createdAt: new Date(Date.now() - 7200000).toISOString()
    },
    {
      id: "lead_103",
      date: new Date().toISOString().split('T')[0],
      nom: "Omar Mansouri",
      telephone: "0655443322",
      produit: "Montre Smartwatch Ultra",
      variante: "Orange",
      quantite: 2,
      prix: 598,
      ville: "Marrakech",
      adresse: "Gueliz, Bd Mohammed V",
      commentaire: "",
      source: "TikTok",
      agent: "Fatima Ezzahra",
      confirmation: "Réserve",
      createdAt: new Date().toISOString()
    }
  ],
  orders: [
    {
      id: "ord_1001",
      date: new Date().toISOString().split('T')[0],
      codeSuivi: "ASICS41",
      destinataire: "Amine Chraibi",
      telephone: "0661998877",
      marchandise: "Asics Gel Kayano 14",
      variante: "Noir 42",
      quantite: 1,
      prix: 450,
      ville: "Casablanca",
      adresse: "Ain Diab, Résidence Les Palmiers",
      commentaire: "Noir 42",
      confirmation: "Valider",
      statut: "DELIVERED",
      statutLabel: "✅ Livré",
      maberrSent: true,
      lastSync: new Date().toISOString(),
      trackingHistory: [
        { status: "NEW_PARCEL", label: "🆕 En Attente", date: new Date(Date.now() - 86400000 * 2).toISOString() },
        { status: "PICKED_UP", label: "📦 Ramassé", date: new Date(Date.now() - 86400000).toISOString() },
        { status: "DISTRIBUTION", label: "🚚 En cours de livraison", date: new Date(Date.now() - 3600000 * 5).toISOString() },
        { status: "DELIVERED", label: "✅ Livré", date: new Date().toISOString() }
      ]
    },
    {
      id: "ord_1002",
      date: new Date().toISOString().split('T')[0],
      codeSuivi: "ASICS42",
      destinataire: "Hamza Berrada",
      telephone: "0672112233",
      marchandise: "Asics Gel Kayano 14",
      variante: "Blanc 41",
      quantite: 1,
      prix: 450,
      ville: "Tanger",
      adresse: "Malabata, Complexe Marina",
      commentaire: "Blanc 41",
      confirmation: "Valider",
      statut: "DISTRIBUTION",
      statutLabel: "🚚 En cours de livraison",
      maberrSent: true,
      lastSync: new Date().toISOString(),
      trackingHistory: [
        { status: "NEW_PARCEL", label: "🆕 En Attente", date: new Date(Date.now() - 86400000).toISOString() },
        { status: "PICKED_UP", label: "📦 Ramassé", date: new Date(Date.now() - 3600000 * 12).toISOString() },
        { status: "DISTRIBUTION", label: "🚚 En cours de livraison", date: new Date().toISOString() }
      ]
    },
    {
      id: "ord_1003",
      date: new Date().toISOString().split('T')[0],
      codeSuivi: "JOR43",
      destinataire: "Khadija Saidi",
      telephone: "0664556677",
      marchandise: "Air Jordan 4 Retro",
      variante: "Military Black 42",
      quantite: 1,
      prix: 520,
      ville: "Fes",
      adresse: "Route d'Imouzzer",
      commentaire: "Military Black 42",
      confirmation: "Valider",
      statut: "NEW_PARCEL",
      statutLabel: "🆕 En Attente",
      maberrSent: true,
      lastSync: new Date().toISOString(),
      trackingHistory: [
        { status: "NEW_PARCEL", label: "🆕 En Attente", date: new Date().toISOString() }
      ]
    }
  ],
  media: [
    {
      id: "media_1",
      filename: "wellness-kit-gallery-1.jpg",
      title: "Wellness Kit Gallery 1",
      collection: "Produits",
      storage: "Local",
      altText: "Coffret soin et bien-être aux huiles naturelles du Maroc",
      url: "https://images.unsplash.com/photo-1608248597263-00079e96e484?auto=format&fit=crop&w=600&q=80",
      sizeKB: 134.2,
      dimensions: "1200x800",
      tags: ["Produit", "Utilisé"],
      subtitle: "Large Moroccan demo products",
      status: "active",
      uploadedAt: "2026-09-14T10:00:00.000Z"
    },
    {
      id: "media_2",
      filename: "watch-prox-gallery-1.jpg",
      title: "Watch ProX Gallery 1",
      collection: "Produits",
      storage: "Local",
      altText: "Montre connectée Smart ProX sport avec bracelet silicone",
      url: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=600&q=80",
      sizeKB: 105.6,
      dimensions: "1200x800",
      tags: ["Produit", "Utilisé"],
      subtitle: "Large Moroccan demo products",
      status: "active",
      uploadedAt: "2026-09-14T10:00:00.000Z"
    },
    {
      id: "media_3",
      filename: "smart-lamp-casa-gallery-1.jpg",
      title: "Smart Lamp Casa Gallery 1",
      collection: "Produits",
      storage: "Local",
      altText: "Lampe LED connectée d'ambiance design salon",
      url: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=600&q=80",
      sizeKB: 91.8,
      dimensions: "1200x800",
      tags: ["Produit", "Utilisé"],
      subtitle: "Large Moroccan demo products",
      status: "active",
      uploadedAt: "2026-09-14T10:00:00.000Z"
    },
    {
      id: "media_4",
      filename: "powerbank-mag-gallery-1.jpg",
      title: "Powerbank MagSafe Gallery 1",
      collection: "Produits",
      storage: "Local",
      altText: "Batterie externe MagSafe 10000mAh pour smartphone",
      url: "https://images.unsplash.com/photo-1609592424074-9544458f4350?auto=format&fit=crop&w=600&q=80",
      sizeKB: 121.0,
      dimensions: "1200x800",
      tags: ["Produit", "Utilisé"],
      subtitle: "Large Moroccan demo products",
      status: "active",
      uploadedAt: "2026-09-14T10:00:00.000Z"
    },
    {
      id: "media_5",
      filename: "nomad-organizer-gallery-1.jpg",
      title: "Nomad Organizer Gallery 1",
      collection: "Produits",
      storage: "Local",
      altText: "Organiseur de voyage cuir pour câbles et accessoires",
      url: "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=600&q=80",
      sizeKB: 195.0,
      dimensions: "1200x800",
      tags: ["Produit", "Utilisé"],
      subtitle: "Large Moroccan demo products",
      status: "active",
      uploadedAt: "2026-09-14T10:00:00.000Z"
    },
    {
      id: "media_6",
      filename: "asics-kayano-black-1.jpg",
      title: "Asics Gel Kayano Noir",
      collection: "Produits",
      storage: "Local",
      altText: "Chaussure de sport Asics Gel Kayano 14 Noir 42",
      url: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=600&q=80",
      sizeKB: 142.5,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Sneakers collection 2026",
      status: "active",
      uploadedAt: "2026-09-12T14:30:00.000Z"
    },
    {
      id: "media_7",
      filename: "asics-kayano-white-1.jpg",
      title: "Asics Gel Kayano Blanc",
      collection: "Produits",
      storage: "Local",
      altText: "Chaussure Asics Gel Kayano 14 Blanc 41",
      url: "https://images.unsplash.com/photo-1600185365483-26d7a4cc7519?auto=format&fit=crop&w=600&q=80",
      sizeKB: 118.4,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Sneakers collection 2026",
      status: "active",
      uploadedAt: "2026-09-12T14:35:00.000Z"
    },
    {
      id: "media_8",
      filename: "jordan4-military-black.jpg",
      title: "Air Jordan 4 Military Black",
      collection: "Produits",
      storage: "Local",
      altText: "Basket Air Jordan 4 Retro Military Black 42",
      url: "https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?auto=format&fit=crop&w=600&q=80",
      sizeKB: 168.0,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Sneakers collection 2026",
      status: "active",
      uploadedAt: "2026-09-10T11:20:00.000Z"
    },
    {
      id: "media_9",
      filename: "jordan4-white-cement.jpg",
      title: "Air Jordan 4 White Cement",
      collection: "Produits",
      storage: "Local",
      altText: "Basket Air Jordan 4 White Cement 43",
      url: "https://images.unsplash.com/photo-1584735935682-2f2b69dff9d2?auto=format&fit=crop&w=600&q=80",
      sizeKB: 154.2,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Sneakers collection 2026",
      status: "active",
      uploadedAt: "2026-09-10T11:25:00.000Z"
    },
    {
      id: "media_10",
      filename: "smartwatch-ultra-orange.jpg",
      title: "Smartwatch Ultra Orange",
      collection: "Produits",
      storage: "Local",
      altText: "Montre connectée Smartwatch Ultra boîtier titane bracelet orange",
      url: "https://images.unsplash.com/photo-1579586337278-3befd40fd17a?auto=format&fit=crop&w=600&q=80",
      sizeKB: 98.7,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Accessoires Tech",
      status: "active",
      uploadedAt: "2026-09-08T09:15:00.000Z"
    },
    {
      id: "media_11",
      filename: "maroccan-leather-bag-1.jpg",
      title: "Sac Cuir Artisanat Fès",
      collection: "Produits",
      storage: "Local",
      altText: "Sac à main cuir véritable fait main à Fès",
      url: "https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=600&q=80",
      sizeKB: 210.4,
      dimensions: "1200x800",
      tags: ["Produit", "Utilisé"],
      subtitle: "Artisanat du Maroc",
      status: "active",
      uploadedAt: "2026-09-05T16:40:00.000Z"
    },
    {
      id: "media_12",
      filename: "argan-cosmetic-oil-set.jpg",
      title: "Pack Huile d'Argan Pur",
      collection: "Produits",
      storage: "Local",
      altText: "Bouteille sérum huile d'argan bio 100% pure pour cheveux et peau",
      url: "https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=600&q=80",
      sizeKB: 112.8,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Cosmétique naturelle bio",
      status: "active",
      uploadedAt: "2026-09-05T16:45:00.000Z"
    },
    {
      id: "media_13",
      filename: "beldi-soap-spa-pack.jpg",
      title: "Coffret Savon Beldi & Gommage",
      collection: "Produits",
      storage: "Local",
      altText: "Coffret hammam marocain savon noir beldi et gant kessa",
      url: "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=600&q=80",
      sizeKB: 88.3,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Hammam & Spa bio",
      status: "active",
      uploadedAt: "2026-09-04T13:10:00.000Z"
    },
    {
      id: "media_14",
      filename: "earbuds-pro-wireless.jpg",
      title: "Écouteurs Sans Fil Pro",
      collection: "Produits",
      storage: "Local",
      altText: "Écouteurs Bluetooth réduction de bruit active",
      url: "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=600&q=80",
      sizeKB: 76.5,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "High-Tech",
      status: "active",
      uploadedAt: "2026-09-03T10:05:00.000Z"
    },
    {
      id: "media_15",
      filename: "vintage-sunglasses-gold.jpg",
      title: "Lunettes de Soleil Gold",
      collection: "Produits",
      storage: "Local",
      altText: "Lunettes de soleil monture dorée style rétro aviateur",
      url: "https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=600&q=80",
      sizeKB: 64.2,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Accessoires Mode",
      status: "active",
      uploadedAt: "2026-09-02T15:20:00.000Z"
    },
    {
      id: "media_16",
      filename: "luxury-perfume-amber.jpg",
      title: "Parfum Oud & Ambre",
      collection: "Produits",
      storage: "Local",
      altText: "Flacon parfum oriental boisé oud et ambre intense",
      url: "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=600&q=80",
      sizeKB: 135.0,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Parfumerie de luxe",
      status: "active",
      uploadedAt: "2026-09-01T18:00:00.000Z"
    },
    {
      id: "media_17",
      filename: "caftan-silk-collection.jpg",
      title: "Collection Caftan Soie",
      collection: "Produits",
      storage: "Local",
      altText: "Caftan marocain traditionnel en soie avec broderie sfifa gold",
      url: "https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=600&q=80",
      sizeKB: 189.6,
      dimensions: "1200x800",
      tags: ["Produit", "Utilisé"],
      subtitle: "Haute Couture Marocaine",
      status: "active",
      uploadedAt: "2026-08-30T12:00:00.000Z"
    },
    {
      id: "media_18",
      filename: "babouche-artisanal-marrakech.jpg",
      title: "Babouches Cuir Marrakech",
      collection: "Produits",
      storage: "Local",
      altText: "Babouches artisanales jaunes en cuir souple cousu main",
      url: "https://images.unsplash.com/photo-1535043934128-cf0b28d52f95?auto=format&fit=crop&w=600&q=80",
      sizeKB: 94.1,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Artisanat & Chaussures",
      status: "active",
      uploadedAt: "2026-08-28T09:40:00.000Z"
    },
    {
      id: "media_19",
      filename: "coffee-maker-portable.jpg",
      title: "Machine Espresso Portable",
      collection: "Produits",
      storage: "Local",
      altText: "Cafetière minipress compacte pour espresso en voyage",
      url: "https://images.unsplash.com/photo-1517668808822-9e428824603b?auto=format&fit=crop&w=600&q=80",
      sizeKB: 102.3,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Maison & Voyage",
      status: "active",
      uploadedAt: "2026-08-25T14:10:00.000Z"
    },
    {
      id: "media_20",
      filename: "gaming-headset-rgb.jpg",
      title: "Casque Gaming RGB Pro",
      collection: "Produits",
      storage: "Local",
      altText: "Casque gamer son surround 7.1 avec micro rétractable",
      url: "https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=600&q=80",
      sizeKB: 145.8,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Gaming & High-Tech",
      status: "active",
      uploadedAt: "2026-08-22T17:30:00.000Z"
    },
    {
      id: "media_21",
      filename: "mini-projector-hd.jpg",
      title: "Mini Projecteur HD Smart",
      collection: "Produits",
      storage: "Local",
      altText: "Vidéoprojecteur de poche Wifi Android 1080p full HD",
      url: "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=600&q=80",
      sizeKB: 128.9,
      dimensions: "1200x800",
      tags: ["Produit", "Utilisé"],
      subtitle: "High-Tech Cinéma",
      status: "active",
      uploadedAt: "2026-08-20T11:00:00.000Z"
    },
    {
      id: "media_22",
      filename: "massage-gun-pro.jpg",
      title: "Pistolet de Massage Muscle",
      collection: "Produits",
      storage: "Local",
      altText: "Appareil de massage musculaire professionnel 6 embouts",
      url: "https://images.unsplash.com/photo-1519823551278-64ac92734fb1?auto=format&fit=crop&w=600&q=80",
      sizeKB: 115.7,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Santé & Récupération",
      status: "active",
      uploadedAt: "2026-08-18T16:15:00.000Z"
    },
    {
      id: "media_23",
      filename: "magnetic-wallet-stand.jpg",
      title: "Portefeuille MagSafe Cuir",
      collection: "Produits",
      storage: "Local",
      altText: "Porte-cartes magnétique cuir véritable pour iPhone",
      url: "https://images.unsplash.com/photo-1627123424574-724758594e93?auto=format&fit=crop&w=600&q=80",
      sizeKB: 58.4,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Accessoires Smartphone",
      status: "active",
      uploadedAt: "2026-08-15T09:50:00.000Z"
    },
    {
      id: "media_24",
      filename: "wireless-charger-stand.jpg",
      title: "Chargeur Sans Fil 3-en-1",
      collection: "Produits",
      storage: "Local",
      altText: "Station de charge sans fil rapide 15W pour téléphone montre écouteurs",
      url: "https://images.unsplash.com/photo-1586953208448-b95a79798f07?auto=format&fit=crop&w=600&q=80",
      sizeKB: 84.6,
      dimensions: "1000x1000",
      tags: ["Produit", "Utilisé"],
      subtitle: "Accessoires Bureau",
      status: "active",
      uploadedAt: "2026-08-12T13:25:00.000Z"
    }
  ],
  logs: [
    { id: "log_1", date: new Date().toISOString(), type: "SYSTEM", message: "Application démarrée avec succès." }
  ],
  users: [
    {
      id: "usr_admin",
      username: "admin",
      password: "admin123",
      nom: "Directeur Général",
      role: "admin",
      telephone: "0600000000",
      createdAt: "2026-10-01T00:00:00.000Z"
    },
    {
      id: "usr_fatima",
      username: "fatima",
      password: "agent123",
      nom: "Fatima Ezzahra",
      role: "agent",
      agentId: "agent_1",
      telephone: "0661234567",
      createdAt: "2026-10-01T00:00:00.000Z"
    },
    {
      id: "usr_yassine",
      username: "yassine",
      password: "agent123",
      nom: "Yassine El Amrani",
      role: "agent",
      agentId: "agent_2",
      telephone: "0662345678",
      createdAt: "2026-10-01T00:00:00.000Z"
    },
    {
      id: "usr_anass",
      username: "anass",
      password: "agent123",
      nom: "anass berrichou",
      role: "agent",
      agentId: "agent_1790256803731",
      telephone: "0636160618",
      createdAt: "2026-10-01T00:00:00.000Z"
    }
  ]
};

class Database {
  constructor() {
    this.ensureDbExists();
    this.data = this.read();
  }

  ensureDbExists() {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      fs.writeFileSync(DB_FILE, JSON.stringify(INITIAL_DATA, null, 2), 'utf-8');
    }
  }

  read() {
    try {
      const content = fs.readFileSync(DB_FILE, 'utf-8');
      const data = JSON.parse(content);
      if (!data.blacklist || data.blacklist.length === 0) data.blacklist = INITIAL_DATA.blacklist;
      if (!data.expenses || data.expenses.length === 0) data.expenses = INITIAL_DATA.expenses;
      if (!data.products || data.products.length === 0) data.products = INITIAL_DATA.products;
      if (!data.users || data.users.length === 0) data.users = INITIAL_DATA.users;
      return data;
    } catch (e) {
      console.error('Error reading DB, using initial data:', e);
      return INITIAL_DATA;
    }
  }

  save() {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2), 'utf-8');
      return true;
    } catch (e) {
      console.error('Error saving DB:', e);
      return false;
    }
  }

  // --- Settings ---
  getSettings() {
    return this.data.settings || INITIAL_DATA.settings;
  }

  updateSettings(newSettings) {
    this.data.settings = { ...this.data.settings, ...newSettings };
    this.save();
    return this.data.settings;
  }

  // --- Leads ---
  getLeads() {
    const list = [...(this.data.leads || [])];
    return list.sort((a, b) => parseItemTimeToSort(b) - parseItemTimeToSort(a));
  }

  getLeadById(id) {
    return (this.data.leads || []).find(l => l.id === id);
  }

  addLead(lead) {
    const id = "lead_" + Date.now();
    const newLead = {
      id,
      date: lead.date || new Date().toISOString().split('T')[0],
      nom: lead.nom || '',
      telephone: lead.telephone || '',
      produit: lead.produit || '',
      variante: lead.variante || '',
      quantite: Number(lead.quantite) || 1,
      prix: Number(lead.prix) || 0,
      ville: lead.ville || '',
      adresse: lead.adresse || '',
      commentaire: lead.commentaire || '',
      source: lead.source || 'WhatsApp',
      agent: lead.agent || '',
      confirmation: lead.confirmation || 'Réserve',
      createdAt: new Date().toISOString()
    };
    this.data.leads.unshift(newLead);
    this.logAction("LEAD_ADDED", `Nouveau lead ajouté: ${newLead.nom} (${newLead.produit})`);
    this.save();
    return newLead;
  }

  updateLead(id, updates) {
    const index = this.data.leads.findIndex(l => l.id === id);
    if (index === -1) return null;
    const oldConfirmation = this.data.leads[index].confirmation;
    this.data.leads[index] = { ...this.data.leads[index], ...updates };

    let converted = null;
    if (updates.confirmation === 'Valider' && oldConfirmation !== 'Valider') {
      converted = this.convertLeadToOrder(id);
    }

    this.save();
    return converted?.order ? { ...this.data.leads[index], converted } : this.data.leads[index];
  }

  deleteLead(id) {
    const index = this.data.leads.findIndex(l => l.id === id);
    if (index === -1) return false;
    const removed = this.data.leads.splice(index, 1);
    this.logAction("LEAD_DELETED", `Lead supprimé: ${removed[0].nom}`);
    this.save();
    return true;
  }

  // --- Orders ---
  getOrders() {
    const list = [...(this.data.orders || [])];
    return list.sort((a, b) => parseItemTimeToSort(b) - parseItemTimeToSort(a));
  }

  getOrderById(id) {
    return (this.data.orders || []).find(o => o.id === id);
  }

  addOrder(order) {
    const id = "ord_" + Date.now();
    const newOrder = {
      id,
      date: order.date || new Date().toISOString().split('T')[0],
      codeSuivi: order.codeSuivi || this.generateNextCode(order.marchandise),
      destinataire: order.destinataire || '',
      telephone: order.telephone || '',
      marchandise: order.marchandise || '',
      variante: order.variante || '',
      quantite: Number(order.quantite) || 1,
      prix: Number(order.prix) || 0,
      ville: order.ville || '',
      adresse: order.adresse || '',
      commentaire: order.commentaire || order.variante || '',
      confirmation: order.confirmation || 'Valider',
      statut: order.statut || 'NEW_PARCEL',
      statutLabel: order.statutLabel || '🆕 En Attente',
      interditOuvrir: Boolean(order.interditOuvrir),
      echange: Boolean(order.echange),
      interditEssaie: Boolean(order.interditEssaie),
      maberrSent: Boolean(order.maberrSent),
      lastSync: new Date().toISOString(),
      trackingHistory: order.trackingHistory || [
        { status: order.statut || 'NEW_PARCEL', label: order.statutLabel || '🆕 En Attente', date: new Date().toISOString() }
      ],
      createdAt: new Date().toISOString()
    };
    this.data.orders.unshift(newOrder);
    this.logAction("ORDER_ADDED", `Nouvelle commande: ${newOrder.codeSuivi} pour ${newOrder.destinataire}`);
    this.save();
    return newOrder;
  }

  updateOrder(id, updates) {
    const index = this.data.orders.findIndex(o => o.id === id);
    if (index === -1) return null;
    const oldOrder = this.data.orders[index];

    // If confirmation status changed to Annuler, Réserve, or Pas de reponse, sync back to leads and REMOVE from orders
    const leadTargetStatuses = ['Annuler', 'Annulé', 'Réserve', 'Pas de reponse 1', 'Pas de reponse 2', 'Pas de reponse 3'];
    if (updates.confirmation && leadTargetStatuses.includes(updates.confirmation) && updates.confirmation !== oldOrder.confirmation) {
      // Find existing lead by leadId, convertedOrderId, or matching telephone & merchandise
      const existingLeadIndex = (this.data.leads || []).findIndex(l => 
        (oldOrder.leadId && l.id === oldOrder.leadId) ||
        l.convertedOrderId === oldOrder.id ||
        (l.telephone && l.telephone === oldOrder.telephone && l.produit === oldOrder.marchandise)
      );

      const targetStatus = updates.confirmation === 'Annulé' ? 'Annuler' : updates.confirmation;

      if (existingLeadIndex !== -1) {
        this.data.leads[existingLeadIndex] = {
          ...this.data.leads[existingLeadIndex],
          confirmation: targetStatus
        };
        this.logAction("LEAD_STATUS_SYNCED", `Lead ${this.data.leads[existingLeadIndex].nom} mis à jour vers "${targetStatus}"`);
      } else {
        const newLead = {
          date: oldOrder.date || new Date().toISOString().split('T')[0],
          nom: oldOrder.destinataire,
          telephone: oldOrder.telephone,
          produit: oldOrder.marchandise,
          variante: oldOrder.variante,
          quantite: oldOrder.quantite || 1,
          prix: oldOrder.prix || 0,
          ville: oldOrder.ville,
          adresse: oldOrder.adresse,
          commentaire: oldOrder.commentaire,
          confirmation: targetStatus,
          source: 'Commandes',
          orderCode: oldOrder.codeSuivi
        };
        this.addLead(newLead);
        this.logAction("ORDER_MOVED_TO_LEAD", `Commande ${oldOrder.codeSuivi} retournée vers Leads (${targetStatus})`);
      }

      // Remove from orders table so it no longer appears in Orders tab
      const removed = this.data.orders.splice(index, 1)[0];
      this.save();
      return { ...removed, ...updates, movedToLeads: true };
    }

    this.data.orders[index] = { ...this.data.orders[index], ...updates };
    this.save();
    return this.data.orders[index];
  }

  deleteOrder(id) {
    const index = this.data.orders.findIndex(o => o.id === id);
    if (index === -1) return false;
    const removed = this.data.orders.splice(index, 1);
    this.logAction("ORDER_DELETED", `Commande supprimée: ${removed[0].codeSuivi}`);
    this.save();
    return true;
  }

  // Generate tracking code like ASICS42 -> ASICS43 or product-configured prefix (ASICS, GEL, XGUIN...)
  generateNextCode(productName) {
    if (!productName) return "CMD" + Math.floor(1000 + Math.random() * 9000);

    let prefix = null;
    const cleanProdName = String(productName).trim().toLowerCase();

    // 1. Check if configured in products catalog
    if (this.data.products && Array.isArray(this.data.products)) {
      const found = this.data.products.find(p => {
        if (!p) return false;
        const pNom = String(p.nom || '').trim().toLowerCase();
        return pNom === cleanProdName || cleanProdName.includes(pNom) || pNom.includes(cleanProdName);
      });
      if (found && (found.prefix || found.trackingPrefix)) {
        prefix = String(found.prefix || found.trackingPrefix).toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
      }
    }

    // 2. Fallback to product name clean uppercase prefix (up to 6 chars)
    if (!prefix) {
      prefix = productName
        .toUpperCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Z0-9]/g, "")
        .substring(0, 6) || "CMD";
    }

    let maxNum = 0;
    (this.data.orders || []).forEach(o => {
      const code = String(o.codeSuivi || '').toUpperCase();
      if (code.startsWith(prefix)) {
        const numPart = code.replace(prefix, '').replace(/[^0-9]/g, '');
        const num = parseInt(numPart, 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      }
    });
    return `${prefix}${maxNum + 1}`;
  }

  // Convert Lead to Order (like in Google Sheet)
  convertLeadToOrder(leadId) {
    const lead = this.getLeadById(leadId);
    if (!lead) return null;

    // Idempotency: Check if an order was already created for this lead
    if (lead.convertedOrderId) {
      const existingOrder = this.getOrderById(lead.convertedOrderId);
      if (existingOrder) {
        return { order: existingOrder, lead, alreadyConverted: true };
      }
    }

    // Guard: if lead is already Converti, check existing orders
    if (lead.confirmation === "Converti") {
      const existingOrder = (this.data.orders || []).find(o => o.leadId === leadId);
      if (existingOrder) {
        return { order: existingOrder, lead, alreadyConverted: true };
      }
    }

    const codeSuivi = this.generateNextCode(lead.produit);
    const newOrder = {
      leadId: lead.id,
      date: lead.date || new Date().toISOString().split('T')[0],
      codeSuivi,
      destinataire: lead.nom,
      telephone: lead.telephone,
      marchandise: lead.produit,
      variante: lead.variante,
      quantite: Number(lead.quantite) || 1,
      prix: Number(lead.prix) || 0,
      ville: lead.ville,
      adresse: lead.adresse,
      commentaire: lead.variante || lead.commentaire,
      confirmation: "Valider",
      statut: "NEW_PARCEL",
      statutLabel: "🆕 En Attente",
      maberrSent: false
    };

    const createdOrder = this.addOrder(newOrder);

    // Update lead directly to avoid recursive loop
    const leadIndex = this.data.leads.findIndex(l => l.id === leadId);
    if (leadIndex !== -1) {
      this.data.leads[leadIndex] = {
        ...this.data.leads[leadIndex],
        confirmation: "Converti",
        convertedOrderId: createdOrder.id,
        orderCode: codeSuivi
      };
      this.save();
    }

    this.logAction("LEAD_CONVERTED", `Lead ${lead.nom} converti en commande ${codeSuivi}`);

    return { order: createdOrder, lead: this.getLeadById(leadId) };
  }

  // --- Inventory ---
  getInventoryWithCalculations() {
    const inventory = this.data.inventory || [];
    const orders = this.data.orders || [];
    const leads = this.data.leads || [];

    return inventory.map(item => {
      // Commande Sortie: active orders containing this product & variant
      let sortieCount = 0;
      let venduCount = 0;

      orders.forEach(order => {
        const pMatch = String(order.marchandise || '').trim().toLowerCase() === String(item.produit || '').trim().toLowerCase();
        const vMatch = !item.variante || String(order.variante || '').trim().toLowerCase().includes(String(item.variante || '').trim().toLowerCase());

        if (pMatch && vMatch) {
          const qty = Number(order.quantite) || 1;
          const status = String(order.statut || '');
          const label = String(order.statutLabel || '');

          if (status.includes("DELIVERED") || label.includes("Livré")) {
            venduCount += qty;
          } else if (
            SORTIE_STATUS_KEYWORDS.some(kw => status.includes(kw) || label.includes(kw)) &&
            !status.includes("RETURNED") &&
            !label.includes("Retourné") &&
            !status.includes("CANCELED") &&
            !label.includes("Annulé")
          ) {
            sortieCount += qty;
          }
        }
      });

      // Leads currently in "Réserve"
      let reserveCount = 0;
      leads.forEach(lead => {
        const pMatch = String(lead.produit || '').trim().toLowerCase() === String(item.produit || '').trim().toLowerCase();
        const vMatch = !item.variante || String(lead.variante || '').trim().toLowerCase().includes(String(item.variante || '').trim().toLowerCase());
        if (pMatch && vMatch && lead.confirmation === 'Réserve') {
          reserveCount += Number(lead.quantite) || 1;
        }
      });

      const initial = Number(item.stockInitial) || 0;
      // Business Logic COD Morocco (ASICS Sheet):
      // 1. Stock Restant = Stock Initial - Vendu (physique restant en dépôt)
      const restant = Math.max(0, initial - venduCount);
      // 2. Stock Vendable / Disponible = Stock Restant - Commande Sortie - Leads en Réserve
      const vendable = Math.max(0, restant - sortieCount - reserveCount);
      const disponible = vendable;

      let alerte = "🟢 OK";
      let alerteCode = "OK";
      if (vendable <= 0) {
        alerte = "🔴 Rupture de stock";
        alerteCode = "RUPTURE";
      } else if (vendable <= 5) {
        alerte = "🟡 À surveiller";
        alerteCode = "ATTENTION";
      }

      return {
        ...item,
        commandeSortie: sortieCount,
        vendu: venduCount,
        stockRestant: restant,
        stockVendable: vendable,
        leadsReserve: reserveCount,
        stockDisponible: disponible,
        alerte,
        alerteCode
      };
    });
  }

  addInventoryItem(item) {
    const id = "inv_" + Date.now();
    const newItem = {
      id,
      produit: item.produit || '',
      variante: item.variante || '',
      stockInitial: Number(item.stockInitial) || 0,
      prixVente: Number(item.prixVente) || 0,
      coutAchat: Number(item.coutAchat) || 0,
    };
    this.data.inventory.push(newItem);
    this.logAction("INVENTORY_ADDED", `Nouveau produit inventaire: ${newItem.produit} (${newItem.variante})`);
    this.save();
    return newItem;
  }

  updateInventoryItem(id, updates) {
    const index = this.data.inventory.findIndex(i => i.id === id);
    if (index === -1) return null;
    this.data.inventory[index] = { ...this.data.inventory[index], ...updates };
    this.save();
    return this.data.inventory[index];
  }

  deleteInventoryItem(id) {
    const index = this.data.inventory.findIndex(i => i.id === id);
    if (index === -1) return false;
    this.data.inventory.splice(index, 1);
    this.save();
    return true;
  }

  // --- Team ---
  getTeam() {
    return this.data.team || [];
  }

  addTeamMember(member) {
    const id = "agent_" + Date.now();
    const newMember = {
      id,
      nom: member.nom || '',
      role: member.role || 'Confirmation',
      telephone: member.telephone || '',
      statut: member.statut || 'Actif'
    };
    this.data.team.push(newMember);
    this.save();
    return newMember;
  }

  updateTeamMember(id, updates) {
    const index = this.data.team.findIndex(t => t.id === id);
    if (index === -1) return null;
    this.data.team[index] = { ...this.data.team[index], ...updates };
    this.save();
    return this.data.team[index];
  }

  deleteTeamMember(id) {
    const index = this.data.team.findIndex(t => t.id === id);
    if (index === -1) return false;
    this.data.team.splice(index, 1);
    this.save();
    return true;
  }

  // --- Dashboard KPIs ---
  getDashboardStats() {
    const orders = this.data.orders || [];
    const leads = this.data.leads || [];
    const inventory = this.getInventoryWithCalculations();

    const totalOrders = orders.length;
    let deliveredOrders = 0;
    let returnedOrders = 0;
    let canceledOrders = 0;
    let inProgressOrders = 0;
    let totalRevenue = 0;
    let projectedRevenue = 0;

    orders.forEach(o => {
      const price = Number(o.prix) || 0;
      projectedRevenue += price;
      const status = String(o.statut || '');
      const label = String(o.statutLabel || '');

      if (status.includes("DELIVERED") || label.includes("Livré")) {
        deliveredOrders++;
        totalRevenue += price;
      } else if (status.includes("RETURNED") || label.includes("Retourné")) {
        returnedOrders++;
      } else if (status.includes("CANCELED") || label.includes("Annulé") || o.confirmation === "Annuler") {
        canceledOrders++;
      } else {
        inProgressOrders++;
      }
    });

    const deliveryRate = totalOrders > 0 ? Math.round((deliveredOrders / totalOrders) * 100) : 0;
    const returnRate = totalOrders > 0 ? Math.round((returnedOrders / totalOrders) * 100) : 0;

    const totalLeads = leads.length;
    const convertedLeads = leads.filter(l => l.confirmation === "Converti" || l.confirmation === "Valider").length;
    const conversionRate = totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 100) : 0;

    const lowStockItems = inventory.filter(i => i.stockRestant <= 5);

    // Agent performance
    const agentStats = {};
    (this.data.team || []).forEach(t => {
      agentStats[t.nom] = { assigned: 0, converted: 0, revenue: 0 };
    });
    leads.forEach(l => {
      if (l.agent && agentStats[l.agent]) {
        agentStats[l.agent].assigned++;
        if (l.confirmation === "Converti") {
          agentStats[l.agent].converted++;
          agentStats[l.agent].revenue += Number(l.prix) || 0;
        }
      }
    });

    return {
      kpis: {
        totalOrders,
        deliveredOrders,
        returnedOrders,
        canceledOrders,
        inProgressOrders,
        deliveryRate,
        returnRate,
        totalRevenue,
        projectedRevenue,
        totalLeads,
        convertedLeads,
        conversionRate,
      },
      lowStockItems,
      agentPerformance: Object.keys(agentStats).map(name => ({
        name,
        assigned: agentStats[name].assigned,
        converted: agentStats[name].converted,
        revenue: agentStats[name].revenue,
        rate: agentStats[name].assigned > 0 ? Math.round((agentStats[name].converted / agentStats[name].assigned) * 100) : 0
      })),
      recentLogs: (this.data.logs || []).slice(-10).reverse()
    };
  }

  logAction(type, message) {
    if (!this.data.logs) this.data.logs = [];
    this.data.logs.push({
      id: "log_" + Date.now(),
      date: new Date().toISOString(),
      type,
      message
    });
    if (this.data.logs.length > 200) {
      this.data.logs = this.data.logs.slice(-200);
    }
  }

  getLogs() {
    return (this.data.logs || []).slice(-50).reverse();
  }

  // --- Media Assets ---
  ensureMediaInitialized() {
    if (!this.data.media || this.data.media.length === 0) {
      this.data.media = INITIAL_DATA.media || [];
      this.save();
    }
  }

  getMedia(query = '', collection = "Vue d'ensemble", storage = 'Tous stockages') {
    this.ensureMediaInitialized();
    let items = this.data.media || [];

    // Filter by collection / tab
    if (collection === 'Corbeille') {
      items = items.filter(m => m.status === 'trashed');
    } else {
      items = items.filter(m => m.status !== 'trashed');
      if (collection && collection !== "Vue d'ensemble") {
        items = items.filter(m => m.collection === collection);
      }
    }

    // Filter by storage
    if (storage && storage !== 'Tous stockages') {
      items = items.filter(m => m.storage === storage);
    }

    // Filter by search text
    if (query && query.trim()) {
      const q = query.toLowerCase().trim();
      items = items.filter(m =>
        (m.title && m.title.toLowerCase().includes(q)) ||
        (m.filename && m.filename.toLowerCase().includes(q)) ||
        (m.altText && m.altText.toLowerCase().includes(q)) ||
        (m.subtitle && m.subtitle.toLowerCase().includes(q))
      );
    }

    const activeAssets = (this.data.media || []).filter(m => m.status !== 'trashed');
    const totalSizeKB = activeAssets.reduce((sum, m) => sum + (Number(m.sizeKB) || 0), 0);
    const totalMB = (totalSizeKB / 1024).toFixed(2);
    const avgKB = activeAssets.length > 0 ? (totalSizeKB / activeAssets.length).toFixed(1) : 0;
    const withAlt = activeAssets.filter(m => m.altText && m.altText.trim() !== '').length;
    const altPercent = activeAssets.length > 0 ? Math.round((withAlt / activeAssets.length) * 100) : 100;

    // Group media by Product (Product Albums)
    const productGroups = {};
    activeAssets.forEach(m => {
      const pName = m.produit || 'Non attribué';
      if (!productGroups[pName]) {
        productGroups[pName] = {
          productName: pName,
          photoCount: 0,
          totalSizeKB: 0,
          coverUrl: m.url,
          items: []
        };
      }
      productGroups[pName].photoCount++;
      productGroups[pName].totalSizeKB += Number(m.sizeKB) || 0;
      productGroups[pName].items.push(m);
    });

    const productAlbums = Object.values(productGroups).map(g => ({
      ...g,
      totalSizeMB: (g.totalSizeKB / 1024).toFixed(2) + ' MB'
    }));

    return {
      items,
      productAlbums,
      stats: {
        activeCount: activeAssets.length,
        filteredCount: items.length,
        productAlbumsCount: productAlbums.length,
        totalMB: `${totalMB.replace('.', ',')} MB`,
        avgKB: `${avgKB.replace('.', ',')} KB`,
        altCoverage: `${altPercent}%`,
        readyAltCount: withAlt,
        missingAltCount: activeAssets.length - withAlt,
        categories: {
          bibliotheque: activeAssets.filter(m => m.collection === 'Bibliothèque').length,
          produits: activeAssets.filter(m => m.collection === 'Produits').length,
          pages: activeAssets.filter(m => m.collection === 'Pages').length,
          avatars: activeAssets.filter(m => m.collection === 'Avatars').length,
        },
        storage: {
          local: activeAssets.filter(m => m.storage === 'Local').length,
          s3: activeAssets.filter(m => m.storage === 'S3').length,
        }
      }
    };
  }

  addMedia(mediaItem) {
    this.ensureMediaInitialized();
    const newItem = {
      id: `media_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      filename: mediaItem.filename || `asset-${Date.now()}.jpg`,
      title: mediaItem.title || mediaItem.filename || 'Nouveau média',
      produit: mediaItem.produit || 'Général',
      collection: mediaItem.collection || 'Produits',
      storage: mediaItem.storage || 'Local',
      altText: mediaItem.altText || '',
      url: mediaItem.url || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=600&q=80',
      sizeKB: Number(mediaItem.sizeKB) || 85.0,
      dimensions: mediaItem.dimensions || '1200x800',
      tags: mediaItem.tags || [mediaItem.produit || 'Produit', 'Utilisé'],
      subtitle: mediaItem.subtitle || (mediaItem.produit ? `Photos pour ${mediaItem.produit}` : 'Importé manuellement'),
      status: 'active',
      uploadedAt: new Date().toISOString()
    };
    this.data.media.unshift(newItem);
    this.save();
    this.logAction("MEDIA_ADDED", `Asset photo "${newItem.filename}" attribué au produit "${newItem.produit}".`);
    return newItem;
  }

  updateMedia(id, updates) {
    this.ensureMediaInitialized();
    const item = this.data.media.find(m => m.id === id);
    if (!item) return null;
    Object.assign(item, updates);
    this.save();
    return item;
  }

  deleteMedia(id, permanent = false) {
    this.ensureMediaInitialized();
    const index = this.data.media.findIndex(m => m.id === id);
    if (index === -1) return false;

    if (permanent || this.data.media[index].status === 'trashed') {
      this.data.media.splice(index, 1);
      this.logAction("MEDIA_DELETED", `Fichier média supprimé définitivement.`);
    } else {
      this.data.media[index].status = 'trashed';
      this.logAction("MEDIA_TRASHED", `Fichier média déplacé dans la corbeille.`);
    }
    this.save();
    return true;
  }

  restoreMedia(id) {
    this.ensureMediaInitialized();
    const item = this.data.media.find(m => m.id === id);
    if (!item) return false;
    item.status = 'active';
    this.save();
    this.logAction("MEDIA_RESTORED", `Fichier média restauré.`);
    return item;
  }

  // ─── 🛡️ BLACKLIST & CLIENT SCORING ───────────────────────────
  getBlacklist() {
    if (!this.data.blacklist) this.data.blacklist = [];
    return this.data.blacklist;
  }

  addToBlacklist(entry) {
    if (!this.data.blacklist) this.data.blacklist = [];
    const id = "bl_" + Date.now();
    const cleanPhone = String(entry.telephone || '').replace(/\D/g, '');
    const formattedPhone = cleanPhone.length === 9 && (cleanPhone.startsWith('6') || cleanPhone.startsWith('7')) ? '0' + cleanPhone : cleanPhone;

    const newEntry = {
      id,
      telephone: formattedPhone,
      nom: entry.nom || 'Client Inconnu',
      motif: entry.motif || 'Refus de livraison ou faux numéro',
      date: entry.date || new Date().toISOString().split('T')[0]
    };
    this.data.blacklist.unshift(newEntry);
    this.logAction("BLACKLIST_ADDED", `Client blacklisté: ${newEntry.nom} (${newEntry.telephone})`);
    this.save();
    return newEntry;
  }

  deleteFromBlacklist(id) {
    if (!this.data.blacklist) this.data.blacklist = [];
    const index = this.data.blacklist.findIndex(b => b.id === id || b.telephone === id);
    if (index === -1) return false;
    const removed = this.data.blacklist.splice(index, 1);
    this.logAction("BLACKLIST_REMOVED", `Client retiré de la blacklist: ${removed[0].nom}`);
    this.save();
    return true;
  }

  getClientTrustScore(phone) {
    if (!phone) {
      return { score: 75, level: "NEW", label: "Nouveau client", isBlacklisted: false, stats: { total: 0, delivered: 0, returned: 0, canceled: 0 } };
    }
    const cleanPhone = String(phone).replace(/\D/g, '');
    const normalizedPhone = cleanPhone.startsWith('212') ? '0' + cleanPhone.slice(3) : cleanPhone;

    // 1. Check blacklist
    if (!this.data.blacklist) this.data.blacklist = [];
    const isBl = this.data.blacklist.find(b => {
      const bClean = String(b.telephone || '').replace(/\D/g, '');
      const bNorm = bClean.startsWith('212') ? '0' + bClean.slice(3) : bClean;
      return bNorm === normalizedPhone;
    });

    if (isBl) {
      return {
        score: 0,
        level: "BLACKLIST",
        label: "⛔ BLACKLISTÉ / Risque Critique",
        isBlacklisted: true,
        motif: isBl.motif || "Client dans la liste noire",
        stats: { total: 0, delivered: 0, returned: 0, canceled: 0 }
      };
    }

    // 2. Orders History Analysis
    const clientOrders = (this.data.orders || []).filter(o => {
      const oClean = String(o.telephone || '').replace(/\D/g, '');
      const oNorm = oClean.startsWith('212') ? '0' + oClean.slice(3) : oClean;
      return oNorm === normalizedPhone;
    });

    let delivered = 0;
    let returned = 0;
    let canceled = 0;

    clientOrders.forEach(o => {
      const s = String(o.statut || '').toUpperCase();
      const l = String(o.statutLabel || '').toLowerCase();
      if (s.includes("DELIVERED") || l.includes("livré")) delivered++;
      else if (s.includes("RETURN") || l.includes("retour")) returned++;
      else if (s.includes("CANCEL") || l.includes("annul") || o.confirmation === "Annuler") canceled++;
    });

    const total = clientOrders.length;
    if (total === 0) {
      return {
        score: 75,
        level: "NEW",
        label: "🟢 Nouveau Client (Fiable)",
        isBlacklisted: false,
        stats: { total: 0, delivered: 0, returned: 0, canceled: 0 }
      };
    }

    if (returned >= 2 || (returned >= 1 && total === 1)) {
      return {
        score: 20,
        level: "HIGH_RISK",
        label: `⚠️ Risque Élevé (${returned} retour${returned > 1 ? 's' : ''})`,
        isBlacklisted: false,
        motif: `Ce client a déjà ${returned} colis retourné(s)`,
        stats: { total, delivered, returned, canceled }
      };
    }

    if (delivered >= 2 && returned === 0) {
      return {
        score: 98,
        level: "VIP_SAFE",
        label: `🏆 Client VIP Fiable (${delivered} livrées)`,
        isBlacklisted: false,
        stats: { total, delivered, returned, canceled }
      };
    }

    if (delivered >= 1 && returned === 0) {
      return {
        score: 90,
        level: "SAFE",
        label: `🟢 Client Fiable (${delivered} livrée)`,
        isBlacklisted: false,
        stats: { total, delivered, returned, canceled }
      };
    }

    if (canceled >= 2) {
      return {
        score: 40,
        level: "MEDIUM_RISK",
        label: `🟡 Attention (${canceled} annulations)`,
        isBlacklisted: false,
        motif: `Ce client a déjà annulé ${canceled} fois`,
        stats: { total, delivered, returned, canceled }
      };
    }

    return {
      score: 70,
      level: "NEUTRAL",
      label: "🟡 Client Régulier",
      isBlacklisted: false,
      stats: { total, delivered, returned, canceled }
    };
  }

  // ─── 💰 GESTION DÉPENSES & COMPTABILITÉ AVANCÉE ───────────────
  getExpenses() {
    if (!this.data.expenses) this.data.expenses = [];
    return this.data.expenses;
  }

  addExpense(item) {
    if (!this.data.expenses) this.data.expenses = [];
    const id = item.id || "exp_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6);
    const category = item.category || item.type || 'AUTRE';
    const flowType = item.flowType || (['ASICS', 'XGUIN', 'AIR', 'CREDIT'].includes(category) ? 'INCOME' : 'EXPENSE');

    const newExpense = {
      id,
      date: item.date || new Date().toISOString().split('T')[0],
      flowType,
      type: category,
      category,
      source: item.source || 'Manuel',
      montant: Number(item.montant) || 0,
      description: item.description || '',
      produit: item.produit || 'Tous'
    };
    this.data.expenses.unshift(newExpense);
    this.logAction("EXPENSE_ADDED", `Transaction ajoutée: ${newExpense.montant} DH (${newExpense.category})`);
    this.save();
    return newExpense;
  }

  deleteExpense(id) {
    if (!this.data.expenses) this.data.expenses = [];
    const index = this.data.expenses.findIndex(e => e.id === id);
    if (index === -1) return false;
    const removed = this.data.expenses.splice(index, 1);
    this.logAction("EXPENSE_DELETED", `Transaction supprimée: ${removed[0].montant} DH`);
    this.save();
    return true;
  }

  importViperTransactions(transactions) {
    if (!this.data.expenses) this.data.expenses = [];
    // Keep non-VIPER expenses, replace existing VIPER entries
    this.data.expenses = this.data.expenses.filter(e => !e.source || !e.source.includes('VIPER'));
    
    transactions.forEach(t => {
      this.data.expenses.push({
        id: t.id,
        date: t.date,
        flowType: t.flowType,
        type: t.category,
        category: t.category,
        source: 'Google Sheet VIPER',
        montant: Number(t.montant) || 0,
        initialAmount: t.initialAmount,
        frais: t.frais || 0,
        description: t.description || ''
      });
    });
    
    this.logAction("VIPER_IMPORTED", `${transactions.length} transactions importées depuis VIPER Sheet.`);
    this.save();
    return this.data.expenses;
  }

  getFinancialOverview() {
    const orders = this.data.orders || [];
    const inventory = this.data.inventory || [];
    const expenses = this.data.expenses || [];
    const settings = this.data.settings || {};

    const fraisLivre = Number(settings.fraisLivraisonLivre) || 38;
    const fraisRetour = Number(settings.fraisLivraisonRetour) || 15;
    const coutEmballageUnit = Number(settings.coutEmballage) || 5;

    // Cost map
    const costMap = {};
    inventory.forEach(i => {
      costMap[i.produit] = {
        coutAchat: Number(i.coutAchat) || 0,
        prixVente: Number(i.prixVente) || 0
      };
    });

    let deliveredCount = 0;
    let returnedCount = 0;
    let inTransitCount = 0;
    let grossDeliveredRevenue = 0;
    let totalCogs = 0; // Coût achat marchandises livrées

    orders.forEach(o => {
      const status = String(o.statut || '').toUpperCase();
      const label = String(o.statutLabel || '').toLowerCase();
      const price = Number(o.prix || o.montantCOD) || 0;
      const qty = Number(o.quantite) || 1;
      const itemCost = costMap[o.marchandise]?.coutAchat || 0;

      if (status.includes("DELIVERED") || label.includes("livré")) {
        deliveredCount += qty;
        grossDeliveredRevenue += price;
        totalCogs += itemCost * qty;
      } else if (status.includes("RETURN") || label.includes("retour")) {
        returnedCount += qty;
      } else if (!status.includes("CANCEL") && !label.includes("annul") && o.confirmation !== "Annuler") {
        inTransitCount += qty;
      }
    });

    const totalMaberrDeliveryFees = deliveredCount * fraisLivre;
    const totalMaberrReturnFees = returnedCount * fraisRetour;
    const totalMaberrFees = totalMaberrDeliveryFees + totalMaberrReturnFees;
    const totalPackagingCost = (deliveredCount + returnedCount + inTransitCount) * coutEmballageUnit;

    // Category calculation from transactions
    let viperIncome = 0;
    let viperExpense = 0;
    const categoryBreakdown = {};

    expenses.forEach(e => {
      const amt = Number(e.montant) || 0;
      const cat = e.category || e.type || 'AUTRE';
      const flow = e.flowType || (['ASICS', 'XGUIN', 'AIR', 'CREDIT'].includes(cat) ? 'INCOME' : 'EXPENSE');

      if (!categoryBreakdown[cat]) {
        categoryBreakdown[cat] = { flowType: flow, count: 0, total: 0 };
      }
      categoryBreakdown[cat].count++;
      categoryBreakdown[cat].total += amt;

      if (flow === 'INCOME') {
        viperIncome += amt;
      } else {
        viperExpense += amt;
      }
    });

    const totalAdsSpend = categoryBreakdown['ADS spent']?.total || expenses.filter(e => e.type === 'ADS').reduce((s, e) => s + (Number(e.montant) || 0), 0);
    const totalOtherExpenses = viperExpense - totalAdsSpend;
    const totalAllExpenses = viperExpense;

    const netProfit = grossDeliveredRevenue - totalCogs - totalMaberrFees - totalPackagingCost - totalAdsSpend - totalOtherExpenses;
    const netMarginPct = grossDeliveredRevenue > 0 ? Math.round((netProfit / grossDeliveredRevenue) * 100) : 0;
    const realRoas = totalAdsSpend > 0 ? (grossDeliveredRevenue / totalAdsSpend).toFixed(2) : '0';
    const costPerDeliveredOrder = deliveredCount > 0 ? Math.round((totalCogs + totalMaberrFees + totalAdsSpend + totalPackagingCost) / deliveredCount) : 0;

    return {
      grossDeliveredRevenue,
      deliveredCount,
      returnedCount,
      inTransitCount,
      totalCogs,
      fraisLivre,
      fraisRetour,
      totalMaberrDeliveryFees,
      totalMaberrReturnFees,
      totalMaberrFees,
      coutEmballageUnit,
      totalPackagingCost,
      totalAdsSpend,
      totalOtherExpenses,
      totalAllExpenses,
      viperIncome,
      viperExpense,
      viperNetProfit: viperIncome - viperExpense,
      categoryBreakdown,
      netProfit,
      netMarginPct,
      realRoas,
      costPerDeliveredOrder,
      expenses
    };
  }

  // ─── 👟 MODULE PRODUITS (PRODUCTS MANAGEMENT) ────────────────
  ensureProductsInitialized() {
    if (!this.data.products || this.data.products.length === 0) {
      this.data.products = INITIAL_DATA.products || [];
      this.save();
    }
  }

  getProducts() {
    this.ensureProductsInitialized();
    return (this.data.products || []).map(p => {
      const totalVariantes = (p.variantes || []).length;
      const stockTotal = (p.variantes || []).reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
      return {
        ...p,
        totalVariantes,
        stockTotal
      };
    });
  }

  getProductById(id) {
    this.ensureProductsInitialized();
    const p = (this.data.products || []).find(prod => prod.id === id);
    if (!p) return null;
    const totalVariantes = (p.variantes || []).length;
    const stockTotal = (p.variantes || []).reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
    return { ...p, totalVariantes, stockTotal };
  }

  addProduct(productData) {
    this.ensureProductsInitialized();
    const id = "prod_" + Date.now();
    const now = new Date().toISOString();
    const newProduct = {
      id,
      nom: productData.nom || 'Nouveau Produit',
      sku: productData.sku || `SKU-${Date.now().toString().slice(-4)}`,
      categorie: productData.categorie || 'Sneakers',
      marque: productData.marque || 'Viper',
      description: productData.description || '',
      prixAchat: Number(productData.prixAchat) || 0,
      prixVente: Number(productData.prixVente) || 0,
      prefix: (productData.prefix || productData.trackingPrefix || '').toUpperCase().trim(),
      statut: productData.statut || 'Actif',
      imagePrincipale: productData.imagePrincipale || 'https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&w=600&q=80',
      images: Array.isArray(productData.images) ? productData.images : [],
      createdAt: now,
      updatedAt: now,
      couleurs: Array.isArray(productData.couleurs) ? productData.couleurs : ['Noir'],
      tailles: Array.isArray(productData.tailles) ? productData.tailles : ['40', '41', '42'],
      variantes: Array.isArray(productData.variantes) ? productData.variantes : []
    };

    this.data.products.unshift(newProduct);
    this.save();
    this.logAction("PRODUCT_ADDED", `Nouveau produit créé: ${newProduct.nom} (SKU: ${newProduct.sku})`);
    return this.getProductById(id);
  }

  updateProduct(id, updates) {
    this.ensureProductsInitialized();
    const index = this.data.products.findIndex(p => p.id === id);
    if (index === -1) return null;

    const existing = this.data.products[index];
    const updated = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString()
    };

    this.data.products[index] = updated;
    this.save();
    this.logAction("PRODUCT_UPDATED", `Produit mis à jour: ${updated.nom}`);
    return this.getProductById(id);
  }

  toggleProductStatus(id) {
    this.ensureProductsInitialized();
    const product = this.data.products.find(p => p.id === id);
    if (!product) return null;

    product.statut = product.statut === 'Actif' ? 'Inactif' : 'Actif';
    product.updatedAt = new Date().toISOString();
    this.save();
    this.logAction("PRODUCT_STATUS_TOGGLED", `Statut du produit ${product.nom} changé en ${product.statut}`);
    return this.getProductById(id);
  }

  deleteProduct(id) {
    this.ensureProductsInitialized();
    const index = this.data.products.findIndex(p => p.id === id);
    if (index === -1) return false;

    const removed = this.data.products.splice(index, 1);
    this.save();
    this.logAction("PRODUCT_DELETED", `Produit supprimé: ${removed[0].nom}`);
    return true;
  }

  getProductsStats() {
    const products = this.getProducts();
    const totalProduits = products.length;
    const produitsActifs = products.filter(p => p.statut === 'Actif').length;
    const produitsInactifs = products.filter(p => p.statut === 'Inactif').length;
    const totalVariantes = products.reduce((sum, p) => sum + (p.totalVariantes || 0), 0);
    const stockTotal = products.reduce((sum, p) => sum + (p.stockTotal || 0), 0);

    return {
      totalProduits,
      produitsActifs,
      produitsInactifs,
      totalVariantes,
      stockTotal
    };
  }

  // --- Users & Authentication ---
  getUsers() {
    return (this.data.users || []).map(u => ({
      id: u.id,
      username: u.username,
      nom: u.nom,
      role: u.role,
      telephone: u.telephone || '',
      agentId: u.agentId || null,
      createdAt: u.createdAt
    }));
  }

  getUserById(id) {
    const u = (this.data.users || []).find(user => user.id === id);
    if (!u) return null;
    return {
      id: u.id,
      username: u.username,
      nom: u.nom,
      role: u.role,
      telephone: u.telephone || '',
      agentId: u.agentId || null,
      createdAt: u.createdAt
    };
  }

  getUserByUsername(username) {
    return (this.data.users || []).find(
      u => (u.username || '').toLowerCase() === (username || '').trim().toLowerCase()
    );
  }

  authenticate(username, password) {
    const user = this.getUserByUsername(username);
    if (!user) return null;
    if (user.password === password) {
      return {
        id: user.id,
        username: user.username,
        nom: user.nom,
        role: user.role,
        telephone: user.telephone || '',
        agentId: user.agentId || null,
        createdAt: user.createdAt
      };
    }
    return null;
  }

  addUser(userData) {
    if (!this.data.users) this.data.users = [];
    const username = (userData.username || '').trim().toLowerCase();
    if (!username) throw new Error("Le nom d'utilisateur est requis.");

    if (this.data.users.some(u => (u.username || '').toLowerCase() === username)) {
      throw new Error(`Le nom d'utilisateur "${username}" existe déjà.`);
    }

    const id = "usr_" + Date.now();
    const newUser = {
      id,
      username,
      password: userData.password || 'agent123',
      nom: userData.nom || userData.username,
      role: userData.role === 'admin' ? 'admin' : 'agent',
      telephone: userData.telephone || '',
      agentId: userData.agentId || null,
      createdAt: new Date().toISOString()
    };

    this.data.users.push(newUser);
    this.save();
    this.logAction("USER_CREATED", `Compte créé: ${newUser.username} (${newUser.role})`);
    return this.getUserById(id);
  }

  updateUser(id, updates) {
    if (!this.data.users) this.data.users = [];
    const index = this.data.users.findIndex(u => u.id === id);
    if (index === -1) return null;
    const current = this.data.users[index];

    if (updates.username && updates.username.toLowerCase() !== current.username.toLowerCase()) {
      const exists = this.data.users.some(u => u.id !== id && (u.username || '').toLowerCase() === updates.username.toLowerCase());
      if (exists) throw new Error("Ce nom d'utilisateur est déjà utilisé.");
      current.username = updates.username.toLowerCase();
    }

    if (updates.password && updates.password.trim() !== '') {
      current.password = updates.password;
    }
    if (updates.nom !== undefined) current.nom = updates.nom;
    if (updates.role !== undefined) current.role = updates.role;
    if (updates.telephone !== undefined) current.telephone = updates.telephone;
    if (updates.agentId !== undefined) current.agentId = updates.agentId;

    this.save();
    this.logAction("USER_UPDATED", `Compte mis à jour: ${current.username}`);
    return this.getUserById(id);
  }

  deleteUser(id) {
    if (!this.data.users) return false;
    const user = this.data.users.find(u => u.id === id);
    if (!user) return false;
    if (user.username === 'admin') {
      throw new Error("Impossible de supprimer le compte administrateur principal.");
    }
    this.data.users = this.data.users.filter(u => u.id !== id);
    this.save();
    this.logAction("USER_DELETED", `Compte supprimé: ${user.username}`);
    return true;
  }
}

const db = new Database();
module.exports = db;
