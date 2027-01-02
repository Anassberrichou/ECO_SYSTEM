/**
 * leadParser.js — WhatsApp Group Message → Lead Parser
 * 
 * Parses free-form Arabic/French/Darija text messages and extracts:
 * nom, telephone, ville, adresse, produit, variante, prix
 */

const { MABERR_CITIES } = require('../constants');

// ─── Arabic city name → French mapping ───────────────────────────────────────
const ARABIC_TO_FRENCH_CITY = {
  'الدار البيضاء': 'Casablanca',
  'كازا': 'Casablanca',
  'كازابلانكا': 'Casablanca',
  'الرباط': 'RABAT',
  'مراكش': 'Marrakech',
  'فاس': 'Fes',
  'فاس': 'Fes',
  'طنجة': 'Tanger',
  'مكناس': 'Meknès',
  'أكادير': 'Agadir',
  'وجدة': 'Oujda',
  'القنيطرة': 'Kenitra',
  'تطوان': 'Tetouan',
  'سلا': 'Sale',
  'سلة': 'Sale',
  'تمارة': 'Temara',
  'الجديدة': 'El jadida',
  'الصويرة': 'Essaouira',
  'آسفي': 'Safi',
  'صفي': 'Safi',
  'بني ملال': 'Beni Mellal',
  'برشيد': 'Berrechid',
  'سطات': 'Settat',
  'الناظور': 'Nador',
  'خريبكة': 'Khouribga',
  'خنيفرة': 'Khenifra',
  'تازة': 'Taza',
  'العرائش': 'Laarache',
  'خميسات': 'Khemisset',
  'تيفلت': 'Tiflet',
  'بن سليمان': 'Benslimane',
  'الحسيمة': 'Al Hoceima',
  'تاوريرت': 'Taourirt Oujda',
  'المحمدية': 'Mohammedia',
  'ازمور': 'Azemmour',
  'أزمور': 'Azemmour',
  'الفقيه بن صالح': 'Fquih Ben Salah',
  'ورزازات': 'Ouarzazate',
  'زاكورة': 'Zagoura',
  'تنغير': 'Tinghir',
  'ميدلت': 'Midelt',
  'الراشيدية': 'Errachidia',
  'العيون': 'Laayoune ( Ljanob )',
  'الداخلة': 'Dakhla',
  'تارودانت': 'Taroudant',
  'تزنيت': 'Tiznit',
  'كلميم': 'Guelmim',
  'سيدي إفني': 'Sidi Ifni',
  'قلعة السراغنة': 'El Kelaa Des Sraghna',
  'ابن جرير': 'El Kelaa Des Sraghna',
  'اليوسفية': 'Youssoufia',
  'آسا': 'ASSA',
  'الصخيرات': 'Skhirat',
  'سيدي قاسم': 'Sidi Kacem',
  'ازيلال': 'Azilal',
  'افران': 'Ifran',
  'بولمان': 'Boulman FES',
  'جرسيف': 'Guercif',
  'بركان': 'Berkane',
  'الدريوش': 'Driouch',
  'ميسور': 'Missour',
  'بوعرفة': 'Bouarfa',
  'فجيج': 'Figuig',
  'ابو الجعد': 'Abou el Jaad',
  'الخميسات': 'Khemisset',
  'القصر الكبير': 'Ksar El Kebir',
  'اصيلة': 'Assilah',
  'الفنيدق': 'Fnideq',
  'مرتيل': 'Martil',
  'مديق': 'Mdiq',
  'شفشاون': 'Chefchaouen',
  'وزان': 'Ouazzane',
  'صفرو': 'Sefrou',
  'ازرو': 'Azrou',
  'شيشاوة': 'Chichaoua',
  'بن جرير': 'Benguerir',
  'بنكرير': 'Benguerir',
};

// ─── Normalize text for fuzzy matching ───────────────────────────────────────
function normalizeStr(str) {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove accents
    .replace(/['\u2019\u2018]/g, '')  // remove apostrophes
    .replace(/\s+/g, ' ')
    .trim();
}

// Build normalized city map once
const NORMALIZED_CITIES = MABERR_CITIES.map(c => ({
  original: c,
  normalized: normalizeStr(c)
}));

/**
 * Find best matching city from text using fuzzy/partial matching
 * Returns { city: "Casablanca", index: 5, length: 10 } or null
 */
function findCity(text) {
  const normalText = normalizeStr(text);

  // 1. Check Arabic city names first
  for (const [arabic, french] of Object.entries(ARABIC_TO_FRENCH_CITY)) {
    if (text.includes(arabic)) {
      const idx = text.indexOf(arabic);
      return { city: french, index: idx, length: arabic.length, arabicText: arabic };
    }
  }

  // 1b. Common Moroccan Latin spelling aliases
  const CITY_ALIASES = {
    'quneitra': 'Kenitra',
    'qnitra': 'Kenitra',
    'qalaat sraghna': 'El Kelaa Des Sraghna',
    'kelaat sraghna': 'El Kelaa Des Sraghna',
    'casa': 'Casablanca',
    'wazzan': 'Ouazzane'
  };
  for (const [alias, target] of Object.entries(CITY_ALIASES)) {
    const aIdx = normalText.indexOf(alias);
    if (aIdx !== -1) {
      return { city: target, index: aIdx, length: alias.length };
    }
  }

  // 2. Try exact normalized match (longest match first to avoid "Sale" matching "Safi")
  const sorted = [...NORMALIZED_CITIES].sort((a, b) => b.normalized.length - a.normalized.length);
  
  for (const { original, normalized } of sorted) {
    const normIdx = normalText.indexOf(normalized);
    if (normIdx !== -1) {
      const before = normIdx === 0 ? ' ' : normalText[normIdx - 1];
      if (/[\s,.\-\/|]/.test(before) || normIdx === 0) {
        return { city: original, index: normIdx, length: normalized.length };
      }
    }
  }

  // 3. Fuzzy match: compare each word/bigram in text against normalized city names
  // Split text into tokens (words and 2-word combos)
  const tokens = normalText.split(/\s+/);
  for (let i = 0; i < tokens.length; i++) {
    const word1 = tokens[i];
    const word2 = i + 1 < tokens.length ? tokens[i] + ' ' + tokens[i + 1] : null;
    const word3 = i + 2 < tokens.length ? tokens[i] + ' ' + tokens[i + 1] + ' ' + tokens[i + 2] : null;

    for (const { original, normalized } of sorted) {
      if (normalized.length < 4) continue;
      
      // Check word1 against single-word cities
      const cityWords = normalized.split(' ');
      
      // For single-word cities: check Levenshtein against each token
      if (cityWords.length === 1 && word1.length >= 4) {
        const dist = levenshtein(word1, normalized);
        const maxDist = Math.floor(normalized.length * 0.25); // allow 25% error
        if (dist <= maxDist && maxDist >= 1) {
          const idx = normalText.indexOf(word1);
          return { city: original, index: idx, length: word1.length };
        }
      }
      
      // For multi-word cities: check bigram/trigram
      if (cityWords.length === 2 && word2) {
        const dist = levenshtein(word2, normalized);
        const maxDist = Math.floor(normalized.length * 0.2);
        if (dist <= maxDist) {
          const idx = normalText.indexOf(word1);
          return { city: original, index: idx, length: word2.length };
        }
      }
      if (cityWords.length === 3 && word3) {
        const dist = levenshtein(word3, normalized);
        const maxDist = Math.floor(normalized.length * 0.2);
        if (dist <= maxDist) {
          const idx = normalText.indexOf(word1);
          return { city: original, index: idx, length: word3.length };
        }
      }
    }
  }

  return null;
}

/**
 * Levenshtein distance for fuzzy matching
 */
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => i === 0 ? j : j === 0 ? i : 0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i-1] === b[j-1] ? dp[i-1][j-1] : 1 + Math.min(dp[i-1][j], dp[i][j-1], dp[i-1][j-1]);
    }
  }
  return dp[m][n];
}

/**
 * Find best matching product from inventory
 * Returns { produit, variante, prixVente } or null
 */
function findProduct(text, inventory) {
  if (!inventory || inventory.length === 0) return null;
  
  const normalText = normalizeStr(text);
  
  // Get unique product names
  const productNames = [...new Set(inventory.map(i => i.produit))];
  
  let bestMatch = null;
  let bestScore = 0;

  for (const produit of productNames) {
    const normProd = normalizeStr(produit);
    // Try word by word
    const words = normProd.split(' ').filter(w => w.length > 2);
    let matchCount = 0;
    for (const word of words) {
      if (normalText.includes(word)) matchCount++;
    }
    const score = words.length > 0 ? matchCount / words.length : 0;
    if (score > bestScore && score >= 0.5) {
      bestScore = score;
      bestMatch = produit;
    }
  }
  
  return bestMatch;
}

/**
 * Extract phone number from text (Moroccan format)
 * Returns { phone, index, length } or null
 */
function extractPhone(text) {
  // Moroccan phone: 06/07 + 8 digits (allowing spaces, hyphens, or dots between digits), or +212/00212 variants
  const phoneRegex = /(?:\+?212|00212)?[\s.-]?(?:0)?([67](?:[\s.-]?\d){8})/g;
  const match = phoneRegex.exec(text);
  if (match) {
    // Reconstruct as 0XXXXXXXXX (10 digits)
    const digits = match[1].replace(/\D/g, '');
    if (digits.length === 9) {
      const phone = '0' + digits;
      return { phone, index: match.index, length: match[0].length, raw: match[0] };
    }
  }
  return null;
}

/**
 * Extract variante like "Rouge/42", "Noir 42", "safra 41", "42 Noir"
 * Returns { variante, index, length } or null
 */
function extractVariante(text) {
  if (!text) return null;

  // Known colors in French and Moroccan Darija
  const COLOR_WORDS = [
    'noir', 'noire', 'blanc', 'blanche', 'rouge', 'bleu', 'bleue', 'vert', 'verte',
    'gris', 'grise', 'marron', 'rose', 'beige', 'kaki', 'bordeaux', 'camel', 'jaune',
    'orange', 'violet', 'gold', 'argent', 'silver',
    // Darija
    'kahla', 'khal', 'hamra', 'hmar', 'beida', 'byad', 'khadra', 'khdar',
    'safra', 'asfar', 'zar9a', 'zre9', 'gri', 'ramadi'
  ].join('|');

  // 1. Color followed by size: "Noir 42", "rouge/43", "Rouge/41.5", "safra-41"
  const colorThenSizeRegex = new RegExp(`\\b(${COLOR_WORDS})\\s*[\\/\\-\\s]\\s*((?:3[6-9]|4[0-8])(?:\\.5)?)\\b`, 'i');
  const match1 = colorThenSizeRegex.exec(text);
  if (match1) {
    const rawColor = match1[1].toLowerCase();
    // Normalize Darija color names if applicable
    const colorMap = {
      kahla: 'Noir', khal: 'Noir',
      beida: 'Blanc', byad: 'Blanc',
      hamra: 'Rouge', hmar: 'Rouge',
      khadra: 'Vert', khdar: 'Vert',
      safra: 'Jaune', asfar: 'Jaune',
      zar9a: 'Bleu', zre9: 'Bleu',
      gri: 'Gris', ramadi: 'Gris'
    };
    const color = colorMap[rawColor] || (rawColor.charAt(0).toUpperCase() + rawColor.slice(1));
    const size = match1[2];
    return { variante: `${color}/${size}`, index: match1.index, length: match1[0].length };
  }

  // 2. Size followed by color: "42 Noir", "43/rouge"
  const sizeThenColorRegex = new RegExp(`\\b((?:3[6-9]|4[0-8])(?:\\.5)?)\\s*[\\/\\-\\s]\\s*(${COLOR_WORDS})\\b`, 'i');
  const match2 = sizeThenColorRegex.exec(text);
  if (match2) {
    const size = match2[1];
    const rawColor = match2[2].toLowerCase();
    const colorMap = {
      kahla: 'Noir', khal: 'Noir',
      beida: 'Blanc', byad: 'Blanc',
      hamra: 'Rouge', hmar: 'Rouge',
      khadra: 'Vert', khdar: 'Vert',
      safra: 'Jaune', asfar: 'Jaune',
      zar9a: 'Bleu', zre9: 'Bleu',
      gri: 'Gris', ramadi: 'Gris'
    };
    const color = colorMap[rawColor] || (rawColor.charAt(0).toUpperCase() + rawColor.slice(1));
    return { variante: `${color}/${size}`, index: match2.index, length: match2[0].length };
  }

  // 3. Any word with slash/hyphen and size: "Navy/42", "Grey-41.5"
  const generalVarianteRegex = /([A-Za-zÀ-ÿ]+)\s*[\/\-]\s*((?:3[6-9]|4[0-8])(?:\.5)?)/;
  const match3 = generalVarianteRegex.exec(text);
  if (match3) {
    const color = match3[1].charAt(0).toUpperCase() + match3[1].slice(1).toLowerCase();
    const size = match3[2];
    return { variante: `${color}/${size}`, index: match3.index, length: match3[0].length };
  }

  // 4. Pattern: just size number (36-48 range = shoe sizes)
  const sizeOnlyRegex = /\b(3[6-9]|4[0-8])\b/;
  const sizeMatch = sizeOnlyRegex.exec(text);
  if (sizeMatch) {
    return { variante: sizeMatch[1], index: sizeMatch.index, length: sizeMatch[0].length };
  }
  return null;
}

/**
 * Extract custom price from text
 * Returns { prix, index, length } or null
 */
function extractPrice(text) {
  // Remove phone numbers first to avoid matching them
  const textWithoutPhone = text.replace(/(?:\+?212|00212)?[\s.-]?(?:0)?[67](?:[\s.-]?\d){8}/g, '');
  
  // Match explicit "prix X" or "X dh"
  const explicitPrice = /(?:prix|taman)[:\s]*(\d{2,4})|(\d{2,4})\s*(?:dh|DH|Dh|dirham)/i.exec(textWithoutPhone);
  if (explicitPrice) {
    const price = parseInt(explicitPrice[1] || explicitPrice[2], 10);
    if (price >= 50 && price <= 9999) {
      return { prix: price, index: explicitPrice.index, length: explicitPrice[0].length };
    }
  }

  // Fallback: standalone 3-4 digit number on its own line (e.g. "400" without "dh")
  const standaloneLine = /(?:^|\n)\s*(\d{3,4})\s*(?=\n|$)/.exec(textWithoutPhone);
  if (standaloneLine) {
    const price = parseInt(standaloneLine[1], 10);
    if (price >= 100 && price <= 9999) {
      return { prix: price, index: standaloneLine.index, length: standaloneLine[0].length };
    }
  }
  
  return null;
}

/**
 * Extract address written after city or below city (or explicit adr:)
 * Rule from user: "addres dima ghadi nab9a nkatbo mor ville wla tahto"
 */
function extractAddress(rawText, cityMatch, inventory) {
  if (!rawText || !cityMatch) return null;

  // 1. Explicit keyword: "adresse:", "adr:", "ladresse:"
  const explicit = /(?:adresse?|adr|ladresse)[:\s]+(.+?)(?:\r?\n|$)/i.exec(rawText);
  if (explicit && explicit[1].trim().length > 2) {
    let adrContent = explicit[1].trim();
    const vMatch = extractVariante(adrContent);
    const pMatch = extractPhone(adrContent);
    const prMatch = extractPrice(adrContent);
    let stop = adrContent.length;
    if (vMatch && vMatch.index < stop) stop = vMatch.index;
    if (pMatch && pMatch.index < stop) stop = pMatch.index;
    if (prMatch && prMatch.index < stop) stop = prMatch.index;
    adrContent = adrContent.substring(0, stop).trim().replace(/[\s\-:,/]+$/, '');

    // Stop at inventory product
    if (inventory && inventory.length > 0) {
      for (const item of inventory) {
        const pIdx = adrContent.toLowerCase().indexOf(item.produit.toLowerCase());
        if (pIdx > 0) {
          adrContent = adrContent.substring(0, pIdx).trim().replace(/[\s\-:,/]+$/, '');
        }
      }
    }

    if (adrContent.length > 2) return adrContent;
  }

  // 2. Multiline message: check line with city and line below city ("tahto")
  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length > 1) {
    let cityLineIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (findCity(lines[i])) {
        cityLineIdx = i;
        break;
      }
    }

    if (cityLineIdx !== -1) {
      const line = lines[cityLineIdx];
      // Check if line has text after city ("mor ville")
      let afterCity = '';
      if (cityMatch.arabicText && line.includes(cityMatch.arabicText)) {
        const parts = line.split(cityMatch.arabicText);
        afterCity = (parts[1] || '').trim();
      } else {
        const m = findCity(line);
        if (m) {
          afterCity = line.substring(m.index + m.length).trim();
        }
      }
      afterCity = afterCity.replace(/^[\s\-:,/]+/, '').trim();

      // If text on the same line after city is substantial and not phone/variante/price
      if (afterCity.length > 2 && !extractPhone(afterCity) && !extractVariante(afterCity) && !extractPrice(afterCity)) {
        return afterCity;
      }

      // "Wla tahto" -> Check line immediately below city
      if (cityLineIdx + 1 < lines.length) {
        const nextLine = lines[cityLineIdx + 1].trim();
        const isPhone = !!extractPhone(nextLine);
        const isVariante = !!extractVariante(nextLine);
        const isPrice = !!extractPrice(nextLine);
        if (!isPhone && !isVariante && !isPrice && nextLine.length > 2) {
          return nextLine;
        }
      }
    }
  }

  // 3. Single-line message: check text immediately after city ("mor ville")
  let cityEndPos = -1;
  if (cityMatch.arabicText && rawText.includes(cityMatch.arabicText)) {
    const idx = rawText.indexOf(cityMatch.arabicText);
    cityEndPos = idx + cityMatch.arabicText.length;
  } else {
    const m = findCity(rawText);
    if (m) {
      cityEndPos = m.index + m.length;
    }
  }

  if (cityEndPos !== -1 && cityEndPos < rawText.length) {
    let afterText = rawText.substring(cityEndPos).trim();
    afterText = afterText.replace(/^[\s\-:,/]+/, '').trim();

    // Stop at next recognized token: variante, phone, price
    const vMatch = extractVariante(afterText);
    const pMatch = extractPhone(afterText);
    const prMatch = extractPrice(afterText);

    let stopIdx = afterText.length;
    if (vMatch && vMatch.index < stopIdx) stopIdx = vMatch.index;
    if (pMatch && pMatch.index < stopIdx) stopIdx = pMatch.index;
    if (prMatch && prMatch.index < stopIdx) stopIdx = prMatch.index;

    // Also stop before any known product
    if (inventory && inventory.length > 0) {
      for (const item of inventory) {
        const pIdx = afterText.toLowerCase().indexOf(item.produit.toLowerCase());
        if (pIdx !== -1 && pIdx < stopIdx) {
          stopIdx = pIdx;
        }
      }
    }

    const candidate = afterText.substring(0, stopIdx).trim().replace(/[\s\-:,/]+$/, '');
    if (candidate.length > 2) {
      return candidate;
    }
  }

  return null;
}

/**
 * Remove a segment from text by index + length
 */
function removeSegment(text, index, length) {
  return (text.slice(0, index) + ' ' + text.slice(index + length)).replace(/\s+/g, ' ').trim();
}

/**
 * Main parser function
 * @param {string} text - Raw WhatsApp message text
 * @param {Array} inventory - Array of inventory items { produit, variante, prixVente }
 * @returns {Object|null} - Parsed lead or null if parsing failed
 */
function extractCommentaire(text) {
  if (!text) return null;
  const regex = /(?:^|\n)\s*(?:note|commentaire|comment|com|remarque|obs|ملاحظة)\s*[:\-]\s*(.+)/i;
  const match = regex.exec(text);
  if (match && match[1]) {
    const val = match[1].trim();
    if (val) {
      return { commentaire: val, index: match.index, length: match[0].length };
    }
  }
  return null;
}

function stripFieldLabel(line) {
  return String(line || '')
    .replace(/^\s*(?:nom(?:\s+complet)?|client|destinataire|الاسم|الإسم|سمية|ville|المدينة|مدينة|adresse?|adr|العنوان|عنوان|t[eé]l[eé]?phone?|num[eé]?ro?|num|الهاتف|رقم|produit|article|المنتج|prix|price|الثمن|variante?|taille|couleur|اللون|المقاس|commentaire|comment|note|remarque|ملاحظة)\s*[:=\-]\s*/i, '')
    .trim();
}

function parsePurePriceLine(line) {
  const clean = stripFieldLabel(line).replace(/,/g, '.').trim();
  const m = clean.match(/^(\d{2,5}(?:\.\d{1,2})?)\s*(?:dh|dhs|mad|dirham|dirhams|درهم)?$/i);
  if (!m) return null;
  const val = Math.round(Number(m[1]));
  if (val >= 50 && val <= 20000) return val;
  return null;
}

function lookupProductPrice(produitName, inventory = []) {
  if (!produitName || !Array.isArray(inventory) || inventory.length === 0) return 0;
  const normP = normalizeStr(produitName);
  // Exact match first, then partial match
  const exact = inventory.find(i => normalizeStr(i.produit) === normP && Number(i.prixVente) > 0);
  if (exact) return Number(exact.prixVente);
  const partial = inventory.find(i => {
    const ip = normalizeStr(i.produit);
    return ip && (ip.includes(normP) || normP.includes(ip)) && Number(i.prixVente) > 0;
  });
  return partial ? Number(partial.prixVente) : 0;
}

/**
 * Strict Ordered Form Parser:
 * Line 1: nom
 * Line 2: ville (mapped to official carrier city list)
 * Line 3: adresse
 * Line 4: num (phone)
 * Line 5: produit
 * Line 6: prix (optional! if omitted, auto-filled from product catalog)
 * Line 7: variant
 * Line 8+: commentaire (optional)
 */
function parseStructuredForm(text, inventory = []) {
  const rawLines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (rawLines.length < 4) return null;

  // Find which line contains the phone number
  let phoneLineIdx = -1;
  let phoneMatch = null;
  for (let i = 0; i < rawLines.length; i++) {
    const pm = extractPhone(rawLines[i]);
    if (pm) {
      phoneLineIdx = i;
      phoneMatch = pm;
      break;
    }
  }

  // Trigger ordered form mode when phone is on Line 4 (idx 3: nom, ville, adresse, num)
  // OR Line 3 (idx 2: nom, ville, num — when adresse was skipped)
  if (!phoneMatch || (phoneLineIdx !== 3 && phoneLineIdx !== 2)) return null;

  const nom = stripFieldLabel(rawLines[0]) || 'Client';
  const rawVille = stripFieldLabel(rawLines[1]);
  const cityMatch = findCity(rawVille);
  const ville = cityMatch ? cityMatch.city : rawVille;

  let adresse = '';
  if (phoneLineIdx === 3) {
    adresse = stripFieldLabel(rawLines[2]) || ville;
  } else {
    adresse = ville;
  }

  const afterLines = rawLines.slice(phoneLineIdx + 1);

  // Line after phone = produit
  let produit = '';
  let cursor = 0;
  if (afterLines.length > 0) {
    const rawProd = stripFieldLabel(afterLines[0]);
    const matchedProd = findProduct(rawProd, inventory);
    produit = matchedProd || rawProd;
    cursor = 1;
  }

  // Next line: check if it's a price OR directly the variant
  let prix = 0;
  if (cursor < afterLines.length) {
    const explicitPrix = parsePurePriceLine(afterLines[cursor]);
    if (explicitPrix !== null) {
      prix = explicitPrix;
      cursor++;
    }
  }

  // If price was NOT written by the agent, auto-lookup from product catalog
  if (!prix && produit) {
    prix = lookupProductPrice(produit, inventory);
  }

  // Next line = variant
  let variante = '';
  if (cursor < afterLines.length) {
    const rawVar = stripFieldLabel(afterLines[cursor]);
    const varMatch = extractVariante(rawVar);
    variante = varMatch ? varMatch.variante : rawVar;
    cursor++;
  }

  // Remaining lines (if any) = commentaire
  let commentaire = '';
  if (cursor < afterLines.length) {
    commentaire = afterLines.slice(cursor).map(stripFieldLabel).filter(Boolean).join(' | ');
  }

  return {
    nom,
    telephone: phoneMatch.phone,
    ville,
    adresse,
    produit,
    variante,
    prix,
    commentaire
  };
}

function parseLeadMessage(text, inventory) {
  if (!text || text.trim().length < 5) return null;

  // 0a. Try Strict Ordered Form FIRST (nom / ville / adresse / num / produit / [prix] / variant / [commentaire])
  const structured = parseStructuredForm(text, inventory);
  if (structured && structured.telephone) {
    return structured;
  }

  let remaining = text.trim();
  const result = {};

  // 0. Extract explicit commentaire / note line
  const comMatch = extractCommentaire(remaining);
  if (comMatch) {
    result.commentaire = comMatch.commentaire;
    remaining = removeSegment(remaining, comMatch.index, comMatch.length);
  }

  // 1. Extract phone number
  const phoneMatch = extractPhone(remaining);
  if (!phoneMatch) return null; // Phone is mandatory
  result.telephone = phoneMatch.phone;
  remaining = removeSegment(remaining, phoneMatch.index, phoneMatch.length);

  // 2. Extract variante (before city so size numbers don't confuse city parser)
  const varianteMatch = extractVariante(remaining);
  if (varianteMatch) {
    result.variante = varianteMatch.variante;
    remaining = removeSegment(remaining, varianteMatch.index, varianteMatch.length);
  }

  // 3. Extract custom price
  const priceMatch = extractPrice(remaining);
  if (priceMatch) {
    result.prixCustom = priceMatch.prix;
    remaining = removeSegment(remaining, priceMatch.index, priceMatch.length);
  }

  // 4. Find city & extract address (mor ville wla tahto)
  const cityMatch = findCity(remaining);
  if (cityMatch) {
    result.ville = cityMatch.city;

    // Extract address written after or below city
    const extractedAddr = extractAddress(text, cityMatch, inventory);
    if (extractedAddr) {
      result.adresse = extractedAddr;
      // Remove address words from remaining (Unicode-safe for Arabic + French)
      const addrWords = new Set(extractedAddr.toLowerCase().split(/\s+/).map(w => w.trim()).filter(Boolean));
      remaining = remaining.split(/\s+/).filter(w => !addrWords.has(w.toLowerCase())).join(' ');
      // Also remove explicit keywords if present
      remaining = remaining.replace(/(?:adresse?|adr|ladresse)[:\s]*/gi, ' ').replace(/\s+/g, ' ').trim();
    } else {
      result.adresse = result.ville; // Fallback: if no address provided, use ville
    }

    // Remove city text from remaining
    if (cityMatch.arabicText) {
      // Remove Arabic city text directly
      remaining = remaining.replace(cityMatch.arabicText, ' ').replace(/\s+/g, ' ').trim();
    } else {
      // Remove using normalized index
      const normRemaining = normalizeStr(remaining);
      const cityNorm = normalizeStr(cityMatch.city);
      const cityIdx = normRemaining.indexOf(cityNorm);
      if (cityIdx !== -1) {
        remaining = removeSegment(remaining, cityIdx, cityNorm.length);
      }
    }
  }

  // 5. Find product from inventory (or fallback to line after phone in structured format)
  let produitMatch = findProduct(remaining, inventory);
  if (!produitMatch) {
    const rawLines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const pIdx = phoneMatch ? rawLines.findIndex(l => l.includes(phoneMatch.raw.trim())) : -1;
    if (pIdx !== -1 && pIdx + 1 < rawLines.length) {
      const candidate = rawLines[pIdx + 1];
      const candNorm = normalizeStr(candidate);
      if (
        candidate.length >= 2 &&
        candidate.length <= 40 &&
        !/^\d+\s*(dh|dirham)?$/i.test(candNorm) &&
        !(result.variante && candNorm.replace(/\s+/g, '') === normalizeStr(result.variante).replace(/\s+/g, ''))
      ) {
        produitMatch = candidate;
      }
    }
  }
  if (produitMatch) {
    result.produit = produitMatch;
    // Clean product name from address if it slipped in at the end
    if (result.adresse && result.adresse.toLowerCase().endsWith(produitMatch.toLowerCase())) {
      result.adresse = result.adresse.substring(0, result.adresse.toLowerCase().lastIndexOf(produitMatch.toLowerCase())).trim().replace(/[\s\-:,/]+$/, '');
    }
    // Remove product words from remaining
    const normProd = normalizeStr(produitMatch);
    const normRemaining = normalizeStr(remaining);
    const prodIdx = normRemaining.indexOf(normProd);
    if (prodIdx !== -1) {
      remaining = removeSegment(remaining, prodIdx, normProd.length);
    }
  }

  // 6. Find prix from inventory
  if (result.produit) {
    const inventoryItem = inventory.find(i => i.produit === result.produit);
    if (inventoryItem) {
      result.prix = result.prixCustom || inventoryItem.prixVente || 0;
    }
  }
  if (!result.prix && result.prixCustom) {
    result.prix = result.prixCustom;
  }
  
  // 7. Trailing lines after phone (not product/variante/price/city/address) => commentaire; top leftover => nom
  const origLines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const phoneLineIdx = phoneMatch ? origLines.findIndex(l => l.includes(phoneMatch.raw.trim())) : -1;
  const fillerWords = ['salam', 'bonjour', 'bghit', 'commande', 'merci', 'shokran', 'chokran', 'ok', 'wach', 'ha', 'ila'];
  let nomSource = remaining;

  if (!result.commentaire && phoneLineIdx >= 0 && phoneLineIdx < origLines.length - 1) {
    const trailingComments = [];
    for (let i = phoneLineIdx + 1; i < origLines.length; i++) {
      const ol = origLines[i];
      const olNorm = normalizeStr(ol);
      if (!olNorm) continue;
      if (result.produit && (olNorm === normalizeStr(result.produit) || normalizeStr(result.produit).includes(olNorm))) continue;
      if (result.variante && olNorm.replace(/\s+/g, '') === normalizeStr(result.variante).replace(/\s+/g, '')) continue;
      if (/^\d+\s*(dh|dirham|dirhams)?$/i.test(olNorm)) continue;
      if (result.ville && olNorm === normalizeStr(result.ville)) continue;
      if (result.adresse && olNorm === normalizeStr(result.adresse)) continue;
      trailingComments.push(ol);
      for (const w of ol.split(/\s+/)) {
        if (!w) continue;
        const idx = nomSource.toLowerCase().indexOf(w.toLowerCase());
        if (idx !== -1) {
          nomSource = (nomSource.slice(0, idx) + ' ' + nomSource.slice(idx + w.length)).trim();
        }
      }
    }
    if (trailingComments.length > 0) {
      result.commentaire = trailingComments.join(' ');
    }
  }

  nomSource = nomSource
    .replace(/[,\-|\/\\:;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let nomWords = nomSource.split(/\s+/).filter(w => {
    const wn = normalizeStr(w);
    return w.length > 1 && !fillerWords.includes(wn) && !/^\d+$/.test(w);
  });

  result.nom = nomWords.slice(0, 3).join(' ') || 'Client';

  return {
    nom: result.nom || 'Client',
    telephone: result.telephone,
    ville: result.ville || '',
    adresse: result.adresse || result.ville || '',
    produit: result.produit || '',
    variante: result.variante || '',
    prix: result.prix || 0,
    commentaire: result.commentaire || '',
  };
}

module.exports = { parseLeadMessage, findCity, extractPhone, extractVariante, extractPrice, extractAddress };
