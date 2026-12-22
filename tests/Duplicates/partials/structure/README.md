# Duplicates/partials/structure

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/frontend/views/ResultsView.tsx:39` | `findOrCreateFolder` |
| `b.ts` | apps/md-search | `src/frontend/views/ResultsView.tsx:22` | `buildFileTree` |

Наблюдение прогона правила по стенду: находки нет: пара сравнивалась, confidence 0.20 (signature 0.27, structure 0.22, ast 0.14, controlFlow 0.21), ниже порога warn 0.65.

Часть: `a.ts` — строки 39–67 файла `src/frontend/views/ResultsView.tsx`, они входят в `b.ts` (`22–133` того же файла).
Прогон листа: a.ts:1 duplicate [signature], a.ts:7 duplicate [structure] — кода из ожидания движок не эмитит.
Ожидание: [{"path":"b.ts","line":18,"code":"duplicatedPart"}].

Каталог: часть обязана быть записана в `parts` (`partials` в `expected.json`); сегодня в каталоге частей нет — движок печатает duplicate вместо duplicatedPart.

Прогон листа правилом: a.ts:1:duplicate [signature] a.ts:7:duplicate [structure] (статус: gap).

## Правки против 100 % совпадения

- `b.ts` — в копии `findOrCreateFolder`: `existing` → `found`, параметр стрелки `child` → `entry`, `safeAbsolutePath` записан через отрицание, свойства `newFolder` переставлены (объект стал на строку длиннее — на находку `b.ts:18` это не влияет, она выше). Пара сравнивается по-прежнему: `a.ts:1` и `a.ts:7`.
