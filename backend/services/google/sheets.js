'use strict';
/**
 * Client minimal de l'API Google Sheets v4 pour un classeur donné.
 */
const fetch = require('node-fetch');

const API = 'https://sheets.googleapis.com/v4/spreadsheets';

function createSheetsClient({ spreadsheetId, accessToken, http = fetch }) {
  async function call(method, path, body) {
    const res = await http(`${API}/${spreadsheetId}${path}`, {
      method,
      headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`Google Sheets : ${data.error?.message || res.status}`);
    return data;
  }
  const range = r => encodeURIComponent(r);
  return {
    // Onglets : [{ sheetId, title }]
    async sheets() {
      const data = await call('GET', '?fields=sheets.properties(sheetId,title)');
      return (data.sheets || []).map(s => s.properties);
    },
    // Langue du classeur (ex. fr_FR) : décide du séparateur d'arguments des formules
    locale: async () => (await call('GET', '?fields=properties.locale')).properties?.locale || 'en_US',
    batchUpdate: requests => call('POST', ':batchUpdate', { requests }),
    getValues: async r => (await call('GET', `/values/${range(r)}`)).values || [],
    setValues: (r, values) => call('PUT', `/values/${range(r)}?valueInputOption=USER_ENTERED`, { values }),
    clear: r => call('POST', `/values/${range(r)}:clear`, {}),
    append: (r, values) => call('POST', `/values/${range(r)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, { values }),
  };
}

module.exports = { createSheetsClient };
