/**
 * Comprehensive Date Normalization and Exact Date Filtering for Moroccan COD system.
 */

export function normalizeToYYYYMMDD(dateVal) {
  if (!dateVal) return null;
  const str = String(dateVal).trim();
  if (!str) return null;

  // Case 1: ISO string "2026-10-09T..." or "2026-10-09"
  if (str.match(/^\d{4}-\d{2}-\d{2}/)) {
    return str.substring(0, 10);
  }

  // Case 2: "YYYY/MM/DD"
  if (str.match(/^\d{4}\/\d{2}\/\d{2}/)) {
    return str.substring(0, 10).replace(/\//g, '-');
  }

  // Case 3: Moroccan/French format "DD/MM/YYYY" or "D/M/YYYY" or "DD-MM-YYYY"
  const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (dmyMatch) {
    const day = String(dmyMatch[1]).padStart(2, '0');
    const month = String(dmyMatch[2]).padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  // Case 4: Native JS Date object or Timestamp
  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  return null;
}

export function parseDateOrCreatedAtToTime(item) {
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

export function formatDateFR(dateVal) {
  if (!dateVal) return '-';
  const norm = normalizeToYYYYMMDD(dateVal);
  if (!norm) return String(dateVal);
  const [yyyy, mm, dd] = norm.split('-');
  return `${dd}/${mm}/${yyyy}`;
}

export function isSameExactDate(dateVal, targetDateStr) {
  if (!dateVal || !targetDateStr) return false;
  const normalizedVal = normalizeToYYYYMMDD(dateVal);
  const normalizedTarget = normalizeToYYYYMMDD(targetDateStr);
  if (!normalizedVal || !normalizedTarget) return false;
  return normalizedVal === normalizedTarget;
}

export function getOrderCandidateDates(o, activeStatusFilter = 'ALL') {
  if (!o) return [];

  const history = Array.isArray(o.trackingHistory) ? o.trackingHistory : [];

  // Helper to extract step dates for status keywords
  const getDatesForStatus = (term) => {
    const q = String(term).toLowerCase();
    
    // If order was imported from sheet and has only 1 initial tracking step, the event date is order.date!
    if (o.importedFromSheet && history.length <= 1) {
      const s = String(o.statut || '').toLowerCase();
      const l = String(o.statutLabel || '').toLowerCase();
      if (s.includes(q) || l.includes(q)) {
        return [o.date, o.createdAt].filter(Boolean);
      }
      return [];
    }

    // Otherwise (real status transitions logged in trackingHistory)
    const statusSteps = history.filter(step => {
      const s = String(step.status || '').toLowerCase();
      const l = String(step.label || '').toLowerCase();
      return s.includes(q) || l.includes(q);
    });

    if (statusSteps.length > 0) {
      return statusSteps.map(step => step.date || step.timestamp).filter(Boolean);
    }

    return [];
  };

  // 1. If filtering by DELIVERED ('DELIVERED')
  if (activeStatusFilter === 'DELIVERED') {
    const deliveredDates = getDatesForStatus('delivered').concat(getDatesForStatus('livré'));
    if (deliveredDates.length > 0) return deliveredDates;
    if (o.dateLivraison) return [o.dateLivraison];
    const status = String(o.statut || '').toUpperCase();
    const label = String(o.statutLabel || '').toLowerCase();
    if (status.includes('DELIVERED') || label.includes('livré')) {
      return [o.date, o.createdAt].filter(Boolean);
    }
  }

  // 2. If filtering by RETURNED ('RETURNED')
  if (activeStatusFilter === 'RETURNED') {
    const returnedDates = getDatesForStatus('returned').concat(getDatesForStatus('retour'));
    if (returnedDates.length > 0) return returnedDates;
    const status = String(o.statut || '').toUpperCase();
    const label = String(o.statutLabel || '').toLowerCase();
    if (status.includes('RETURN') || label.includes('retour')) {
      return [o.date, o.createdAt].filter(Boolean);
    }
  }

  // 3. If filtering by TRANSIT ('TRANSIT')
  if (activeStatusFilter === 'TRANSIT') {
    const transitDates = getDatesForStatus('distribution').concat(getDatesForStatus('sent')).concat(getDatesForStatus('transit'));
    if (transitDates.length > 0) return transitDates;
    return [o.dateEnvoi, o.date, o.createdAt].filter(Boolean);
  }

  // 4. Default / ALL / WAITING: check order creation date
  return [
    o.date,
    o.createdAt,
    o.dateEnvoi
  ].filter(Boolean);
}

export function getLeadCandidateDates(l) {
  if (!l) return [];
  const primary = l.date || l.createdAt;
  return primary ? [primary] : [];
}

function toLocalYYYYMMDD(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getPresetDateRange(mode) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (mode === 'today') {
    const s = toLocalYYYYMMDD(today);
    return { start: s, end: s };
  }
  if (mode === 'yesterday') {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    const s = toLocalYYYYMMDD(y);
    return { start: s, end: s };
  }
  if (mode === 'week' || mode === '7days') {
    const start = new Date(today);
    start.setDate(start.getDate() - 6);
    return { start: toLocalYYYYMMDD(start), end: toLocalYYYYMMDD(today) };
  }
  if (mode === '30days') {
    const start = new Date(today);
    start.setDate(start.getDate() - 29);
    return { start: toLocalYYYYMMDD(start), end: toLocalYYYYMMDD(today) };
  }
  if (mode === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { start: toLocalYYYYMMDD(start), end: toLocalYYYYMMDD(today) };
  }
  if (mode === 'lastMonth') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { start: toLocalYYYYMMDD(start), end: toLocalYYYYMMDD(end) };
  }
  return null;
}

export function filterByDate(items, dateFilterMode, exactDateStr, startDateStr, endDateStr, dateFieldExtractor) {
  if (!items || !Array.isArray(items)) return [];

  const hasFilter = (dateFilterMode && dateFilterMode !== 'all') || !!exactDateStr || !!startDateStr;
  if (!hasFilter) return items;

  const activeExactTarget = exactDateStr || (dateFilterMode === 'exact' ? exactDateStr : null);
  const presetRange = !activeExactTarget ? getPresetDateRange(dateFilterMode) : null;

  const startTarget = activeExactTarget
    ? normalizeToYYYYMMDD(activeExactTarget)
    : presetRange
    ? presetRange.start
    : startDateStr
    ? normalizeToYYYYMMDD(startDateStr)
    : null;

  const endTarget = activeExactTarget
    ? normalizeToYYYYMMDD(activeExactTarget)
    : presetRange
    ? presetRange.end
    : endDateStr
    ? normalizeToYYYYMMDD(endDateStr)
    : startTarget;

  return items.filter(item => {
    let dates = [];
    if (typeof dateFieldExtractor === 'function') {
      const ext = dateFieldExtractor(item);
      dates = Array.isArray(ext) ? ext.flat(Infinity).filter(Boolean) : [ext].filter(Boolean);
    } else {
      const primary = item.date || item.createdAt || item.dateEnvoi || item.dateCreation || item.uploadedAt;
      dates = primary ? [primary] : [];
    }

    if (dates.length === 0) return false;
    if (!startTarget) return true;

    if (startTarget === endTarget) {
      return dates.some(dVal => isSameExactDate(dVal, startTarget));
    }

    const startTime = new Date(startTarget + 'T00:00:00').getTime();
    const endTime = new Date((endTarget || startTarget) + 'T23:59:59').getTime();
    return dates.some(dVal => {
      const norm = normalizeToYYYYMMDD(dVal);
      if (!norm) return false;
      const t = new Date(norm + 'T12:00:00').getTime();
      return t >= startTime && t <= endTime;
    });
  });
}
