// Разово: дописать сайты из collector/new-sites.json в конец листа «Сайты».
// Пишет только в пустые строки под последним сайтом, существующие строки и оформление не трогает.
import fs from 'node:fs';
import { SHEETS_API, api, connect, readRange } from './google.mjs';
import { host } from './common.mjs';

const conn = await connect();
const values = await readRange(conn, "'Сайты'");
const [header = [], ...rows] = values;
const col = (t) => header.findIndex((h) => String(h).trim().toLowerCase() === t.toLowerCase());
const [iId, iCompany, iSite, iBrand, iCheck, iNote] = ["ID", "Компания", "Сайт", "Бренд", "Проверять", "Заметки"].map(col);
if ([iId, iSite].includes(-1)) throw new Error('В листе «Сайты» нет колонок ID и Сайт');

const known = new Set(rows.map((r) => host(r[iSite])));
let nextId = Math.max(0, ...rows.map((r) => Number(r[iId]) || 0)) + 1;
const fresh = JSON.parse(fs.readFileSync(new URL('./new-sites.json', import.meta.url), 'utf8'))
  .filter(([, , domain]) => !known.has(host(domain)));
const out = fresh.map(([name, brand, domain, note]) => {
  const row = new Array(header.length).fill('');
  row[iId] = nextId++;
  if (iCompany >= 0) row[iCompany] = name;
  row[iSite] = domain.toLowerCase();
  if (iBrand >= 0) row[iBrand] = brand;
  if (iCheck >= 0) row[iCheck] = 'Да';
  if (iNote >= 0) row[iNote] = note || '';
  return row;
});

// Первая строка под последним заполненным сайтом (строка 1 — заголовки).
const first = rows.length + 2;
const last = first + out.length - 1;
if (last > 1000) throw new Error(`Не хватает строк в листе: нужно до ${last}, а в листе их меньше`);
const after = await readRange(conn, `'Сайты'!A${first}:${String.fromCharCode(64 + header.length)}${last}`);
if (after.some((r) => r.some((c) => String(c).trim()))) throw new Error('Под списком уже что-то записано, ничего не пишу');

const end = String.fromCharCode(64 + header.length);
await api(conn.token, `${SHEETS_API}/${conn.id}/values:batchUpdate`, {
  valueInputOption: 'RAW',
  data: [{ range: `'Сайты'!A${first}:${end}${last}`, values: out }],
});
console.log(`Добавлено сайтов: ${out.length} (строки ${first}–${last}), пропущено уже имеющихся: ${JSON.parse(fs.readFileSync(new URL('./new-sites.json', import.meta.url), 'utf8')).length - out.length}`);
