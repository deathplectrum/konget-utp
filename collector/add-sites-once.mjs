// Разово: увеличить листы до 10 000 строк и дописать сайты из collector/new-sites.json в конец листа «Сайты».
// Новые строки наследуют оформление и списки предыдущей строки. Существующие данные не меняются:
// сайты пишутся только в пустые строки под последним сайтом.
import fs from 'node:fs';
import { SHEETS_API, api, connect, readRange } from './google.mjs';
import { host } from './common.mjs';

const ROWS = 10_000;
const TITLES = ['Сайты', 'Сводка', 'Работа сайтов', 'Скрипт Конгет', 'УТП'];
const conn = await connect();
const { token, id } = conn;

// 1. Строки: добавляем недостающие перед последней строкой, чтобы они взяли её оформление.
const info = await api(token, `${SHEETS_API}/${id}?fields=sheets.properties(sheetId,title,gridProperties.rowCount)`);
const requests = [];
for (const s of info.sheets) {
  const { sheetId, title, gridProperties: { rowCount } } = s.properties;
  if (!TITLES.includes(title) || rowCount >= ROWS) continue;
  const add = ROWS - rowCount;
  requests.push(
    { insertDimension: { range: { sheetId, dimension: 'ROWS', startIndex: rowCount - 1, endIndex: rowCount - 1 + add }, inheritFromBefore: true } },
    { updateDimensionProperties: { range: { sheetId, dimension: 'ROWS', startIndex: rowCount - 1, endIndex: ROWS }, properties: { pixelSize: 18 }, fields: 'pixelSize' } },
  );
  console.log(`«${title}»: строк было ${rowCount}, добавляю ${add}`);
}
if (requests.length) await api(token, `${SHEETS_API}/${id}:batchUpdate`, { requests });

// 2. Сайты.
const [header = [], ...rows] = await readRange(conn, "'Сайты'");
const col = (t) => header.findIndex((h) => String(h).trim().toLowerCase() === t.toLowerCase());
const [iId, iCompany, iSite, iBrand, iCheck, iNote] = ['ID', 'Компания', 'Сайт', 'Бренд', 'Проверять', 'Заметки'].map(col);
if ([iId, iSite].includes(-1)) throw new Error('В листе «Сайты» нет колонок ID и Сайт');

const known = new Set(rows.map((r) => host(r[iSite])));
let nextId = Math.max(0, ...rows.map((r) => Number(r[iId]) || 0)) + 1;
const all = JSON.parse(fs.readFileSync(new URL('./new-sites.json', import.meta.url), 'utf8'));
const fresh = all.filter(([, , domain]) => !known.has(host(domain)));
const out = fresh.map(([name, brand, domain, note, check]) => {
  const row = new Array(header.length).fill('');
  row[iId] = nextId++;
  if (iCompany >= 0) row[iCompany] = name;
  row[iSite] = domain;
  if (iBrand >= 0) row[iBrand] = brand;
  if (iCheck >= 0) row[iCheck] = check || 'Да';
  if (iNote >= 0) row[iNote] = note || '';
  return row;
});

// Первая строка под последним заполненным сайтом (строка 1 — заголовки).
const first = rows.length + 2;
const last = first + out.length - 1;
const end = String.fromCharCode(64 + header.length);
const after = await readRange(conn, `'Сайты'!A${first}:${end}${last}`);
if (after.some((r) => r.some((c) => String(c).trim()))) throw new Error('Под списком уже что-то записано, ничего не пишу');

await api(token, `${SHEETS_API}/${id}/values:batchUpdate`, {
  valueInputOption: 'RAW',
  data: [{ range: `'Сайты'!A${first}:${end}${last}`, values: out }],
});
console.log(`Добавлено сайтов: ${out.length} (строки ${first}–${last}), пропущено уже имеющихся: ${all.length - out.length}`);
