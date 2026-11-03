// Разовая замена списка сайтов в таблице по файлу scratch-import/sites-import.json и очистка остальных листов.
// Пишет только значения (оформление не трогает). Флаги старых сайтов («Проверять: Нет», «Проверять УТП», «Проверено вручную», «Заметки»)
// переносятся на тот же домен в новом списке.
import fs from 'node:fs';
import path from 'node:path';
import { log, ROOT, host } from '../collector/common.mjs';
import { SHEETS_API, api, connect } from '../collector/google.mjs';
import { letter } from '../collector/export.mjs';
import { FIRST_DATA_ROW, findHeaderRow } from '../collector/sheet.mjs';

const SITES = 'Сайты';
const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

const { token, id } = await connect();
const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'scratch-import', 'sites-import.json'), 'utf8'));

const info = await api(token, `${SHEETS_API}/${id}?fields=${encodeURIComponent('sheets.properties(title,gridProperties.rowCount)')}`);
const rows = new Map(info.sheets.map((s) => [s.properties.title, s.properties.gridProperties?.rowCount || 0]));
if (!rows.has(SITES)) throw new Error('Нет листа «Сайты»');

// Что стояло в «Сайты» раньше (по заголовкам).
const old = (await api(token, `${SHEETS_API}/${id}/values/${encodeURIComponent(`'${SITES}'!A1:Z${rows.get(SITES)}`)}`)).values || [];
const hAt = Math.max(0, findHeaderRow(old, ['ID', 'Сайт', 'Бренд', 'Компания', 'Проверять']));
const header = old[hAt] || [];
const body = old.slice(hAt + 1);
const first = hAt + 2; // «Сайты» остаётся как есть: шапка в своей строке, данные сразу под ней
const col = (t) => header.findIndex((h) => norm(h) === norm(t));
const ix = { id: col('ID'), company: col('Компания'), site: col('Сайт'), brand: col('Бренд'), resp: col('Ответственный'), check: col('Проверять'), utp: col('Проверять УТП'), manual: col('Проверено вручную'), notes: col('Заметки'), token: col('Токен Конгет') };
if (ix.site < 0 || ix.id < 0) throw new Error('В «Сайты» нет колонок ID и Сайт');
const kept = new Map();
for (const r of body) {
  const h = host(r[ix.site]);
  if (!h) continue;
  const get = (i) => (i < 0 ? '' : String(r[i] ?? '').trim().replace(/^None$/, ''));
  kept.set(h, { resp: get(ix.resp), check: get(ix.check), utp: get(ix.utp), manual: get(ix.manual), notes: get(ix.notes), token: get(ix.token) });
}

const out = list.map((s, i) => {
  const k = kept.get(host(s.site)) || {};
  return { id: i + 1, company: s.company, site: s.site, brand: s.brand, resp: 'Савастьянов А.А.', check: k.check || 'Да', utp: k.utp || '', manual: k.manual || '', notes: k.notes || '', token: k.token || '' };
});
log(`Новых сайтов: ${out.length}, флаги перенесены у: ${out.filter((o) => kept.has(host(o.site))).length}`);

// Очищаем значения колонок, которые знаем (ниже заголовка), в «Сайты» и все данные в остальных листах.
const clear = [];
const colsOf = Object.entries(ix).filter(([, i]) => i >= 0).map(([, i]) => letter(i));
for (const c of colsOf) clear.push(`'${SITES}'!${c}${first}:${c}`);
for (const t of rows.keys()) if (t !== SITES) clear.push(`'${t}'!A${FIRST_DATA_ROW}:AZ`);
await api(token, `${SHEETS_API}/${id}/values:batchClear`, { ranges: clear });

const fit = Math.max(0, rows.get(SITES) - first + 1);
if (out.length > fit) throw new Error(`В «Сайты» места на ${fit} строк, а нужно ${out.length}`);
const put = (key) => out.map((o) => o[key]);
const spec = { id: put('id'), company: put('company'), site: put('site'), brand: put('brand'), resp: put('resp'), check: put('check'), utp: put('utp'), manual: put('manual'), notes: put('notes'), token: put('token') };
const data = Object.entries(spec).filter(([k]) => ix[k] >= 0).map(([k, values]) => ({
  range: `'${SITES}'!${letter(ix[k])}${first}:${letter(ix[k])}${values.length + first - 1}`, majorDimension: 'COLUMNS', values: [values],
}));
await api(token, `${SHEETS_API}/${id}/values:batchUpdate`, { valueInputOption: 'RAW', data });
log(`Готово: «${SITES}» заменён, остальные листы очищены`);
