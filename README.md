# 🚚 MaberrCOD Pro — Application Web E-Commerce COD Maroc
### Système Complet : Maberr Delivery ↔ Rappels Automatiques WhatsApp (Green API)

Application web professionnelle moderne développée pour remplacer et faire évoluer votre Google Sheet & script Apps Script, avec une interface ultra-rapide, responsive (PC, Tablette et Mobile pour vos agents), et connectée en direct avec les APIs **Maberr** et **Green API**.

---

## 🌟 Fonctionnalités Principales

### 1. 📊 Tableau de Bord (Dashboard KPIs)
- **Suivi des Commandes** : Total expéditions, Livrées, En cours / En transit, Retours, Annulations.
- **Taux de Livraison en temps réel** (avec barre de progression et objectif).
- **Chiffre d'Affaires Encaissé (DH)** : Calculé uniquement sur les commandes réellement livrées.
- **Chiffre d'Affaires Projeté (DH)**.
- **Taux de Conversion des Leads** : Ratio de leads validés / convertis.
- **Alertes de Rupture & Stock Faible** : Mise en garde immédiate dès qu'un produit &le; 5 unités.
- **Classement des Agents (Leaderboard)** : Volume de leads traités, taux de conversion et CA généré par chaque agent.
- **Journal d'activité en direct** (logs des envois Maberr, WhatsApp, etc.).

### 2. 📋 Gestion des Leads (Prospects)
- **Filtres Rapides** : *Tous*, *À Rappeler (Pas de réponse)*, *Réserves*, *Convertis*, *Annulés*.
- **Recherche Instantanée** : par nom, téléphone, produit ou ville.
- **Actions Directes par Lead** :
  - 📞 **Appel 1-Clic** : Lance l'appel téléphonique directement.
  - 💬 **WhatsApp 1-Clic** : Ouvre WhatsApp Web / App avec message pré-rempli.
  - 🤖 **Rappels Automatiques (Green API)** : Déclenche l'envoi de l'un des 3 messages de relance en Darija.
- **Conversion Automatique en Commande** : Dès que l'état passe à **"Valider"** (ou via le bouton Convertir), le lead se transforme automatiquement en commande dans l'onglet Commandes !

### 3. 📦 Expéditions & Suivi Maberr (Commandes)
- **Envoi 1-Clic vers Maberr** : Envoie le colis via l'API officielle (`/addparcelsnew`) avec gestion des variantes, commentaires, ouverture autorisée.
- **Envoi Groupé** : Bouton *"Envoyer Validées → Maberr"* pour expédier toutes les nouvelles commandes en une seule fois.
- **Synchronisation en Direct** : Suivi des 39 statuts officiels Maberr avec les couleurs et libellés officiels (🆕 En Attente, 📦 Ramassé, 🚚 En cours de livraison, ✅ Livré, ↩️ Retourné, etc.).
- **Historique de Suivi** : Visualisez toutes les étapes du colis.
- **Copie rapide du code de suivi** en 1 clic.

### 4. 🏷️ Inventaire & Stocks Dynamiques
- **Gestion des Produits et Variantes** (Tailles, Couleurs, etc.).
- **Stock Initial** : Saisie manuelle de vos achats.
- **Commande Sortie (Automatique)** : Calcule automatiquement les articles en cours de livraison (Ramassé &rarr; En action).
- **Vendu (Automatique)** : Calcule automatiquement les articles livrés.
- **Stock Restant (Automatique)** : `Initial - Sortie - Vendu` (un retour réintègre le stock automatiquement !).
- **Badges d'Alerte** :
  - 🟢 **OK** (> 5 restants)
  - 🟡 **À surveiller** (1 à 5 restants)
  - 🔴 **Rupture de stock** (&le; 0)

### 5. 👥 Équipe & Performance des Agents
- Gestion des agents de confirmation et de livraison.
- Attribution des leads.
- Statistiques individuelles en temps réel (conversions, CA).

### 6. ⚙️ Paramètres & Intégrations
- **API Maberr** : Token, Base URL, bouton *"Tester la connexion API"* (affiche les villes disponibles).
- **Green API** : Instance ID, Token, bouton *"Tester l'envoi WhatsApp"*.
- **Personnalisation des Messages Darija** : Modifiez à volonté les textes des 3 rappels automatiques et de confirmation.
- **604 Villes Maberr intégrées** avec autocomplétion.

---

## 🚀 Démarrage Rapide

### 1. Lancer l'application
Dans votre terminal :
```bash
npm start
```
Puis ouvrez votre navigateur sur :
```
http://localhost:5000
```

### 2. Mode Développement (si vous souhaitez modifier le code)
Si vous voulez travailler sur l'interface avec rechargement à chaud (Hot-Reload) :
```bash
# Terminal 1: Serveur API
node server/index.js

# Terminal 2: Interface React
cd client
npm run dev
```

---

## 📂 Structure du Projet
```
maberr-cod-web/
├── server/
│   ├── index.js               # Serveur Express & API REST
│   ├── db.js                  # Gestionnaire de base de données persistante (db.json)
│   ├── constants.js           # 39 statuts Maberr, couleurs officielles et 604 villes
│   └── services/
│       ├── maberrService.js   # Client API Maberr (addparcels, track, listcities)
│       └── whatsappService.js # Client Green API (WhatsApp, formatting 212...)
├── client/
│   ├── src/
│   │   ├── App.jsx            # Application principale React
│   │   ├── api.js             # Client API HTTP
│   │   └── components/        # Dashboard, Leads, Commandes, Inventaire, etc.
│   └── dist/                  # Build de production prêt à l'emploi
├── data/
│   └── db.json                # Base de données locale automatique
└── package.json
```
