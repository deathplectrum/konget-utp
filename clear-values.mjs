// Разовая очистка значений в листах результатов (строки с 3-й, оформление и шапки не трогаем). Лист «Сайты» не трогаем.
import { SHEETS_API, api, connect } from './collector/google.mjs';
const { token, id } = await connect();
const titles = ['Работа сайтов', 'Скрипт Конгет', 'УТП', 'Сводка'];
await api(token, `${SHEETS_API}/${id}/values:batchClear`, { ranges: titles.map((t) => `'${t}'!A3:AZ`) });
console.log('Очищено:', titles.join(', '));
