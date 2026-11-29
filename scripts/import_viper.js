const fs = require('fs');
const path = require('path');

const csvPath = 'C:\\Users\\user\\.gemini\\antigravity\\brain\\f6b62890-bc33-47a6-9d18-f36c98dc2ec5\\.system_generated\\steps\\908\\content.md';
const raw = fs.readFileSync(csvPath, 'utf-8');

const lines = raw.split(/\r?\n/);

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

const transactions = [];

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  if (!line || !line.includes('2026-')) continue;
  
  const cols = parseCsvLine(line);
  const date = cols[1];
  const flowType = cols[3]?.toUpperCase();
  const category = cols[4]?.trim();
  
  if (!date || (flowType !== 'INCOME' && flowType !== 'EXPENSE')) {
    continue;
  }
  
  let val12 = cols[12] ? cols[12].replace(/[^0-9.]/g, '') : '';
  let val6 = cols[6] ? cols[6].replace(/[^0-9.]/g, '') : '';
  let valFrais = cols[9] ? cols[9].replace(/[^0-9.]/g, '') : '';
  
  let finalAmount = parseFloat(val12);
  let initialAmount = parseFloat(val6);
  let frais = parseFloat(valFrais) || 0;
  
  if (isNaN(finalAmount) || finalAmount === 0) {
    if (!isNaN(initialAmount) && initialAmount > 0) {
      finalAmount = initialAmount + frais;
    } else {
      finalAmount = 0;
    }
  }

  const description = cols[13] || '';
  const remarques = cols[14] || '';
  const mergedDesc = [description, remarques].filter(Boolean).join(' | ');
  
  const tx = {
    id: `viper_${i}_${Date.now()}`,
    date,
    flowType,
    type: category,
    category,
    montant: finalAmount,
    initialAmount: !isNaN(initialAmount) ? initialAmount : finalAmount,
    frais,
    description: mergedDesc,
    source: 'Google Sheet VIPER'
  };

  transactions.push(tx);
}

// Load db instance and import
const db = require('../server/db');
db.importViperTransactions(transactions);

console.log(`Successfully imported ${transactions.length} VIPER transactions into db.json!`);

const overview = db.getFinancialOverview();
console.log('\n--- Financial Overview Summary ---');
console.log(`Viper Income: ${overview.viperIncome.toLocaleString()} DH`);
console.log(`Viper Expense: ${overview.viperExpense.toLocaleString()} DH`);
console.log(`Viper Net Profit: ${overview.viperNetProfit.toLocaleString()} DH`);
console.log(`Total Ads Spend: ${overview.totalAdsSpend.toLocaleString()} DH`);
