# Duplicates/partials/control-flow

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:292` | `handleReplaceDone` |
| `b.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:263` | `replaceAll` |

Наблюдение прогона правила по стенду: находки нет: пара сравнивалась, confidence 0.27 (signature 0.24, structure 0.25, ast 0.31, controlFlow 0.26), ниже порога warn 0.65.

Часть: `a.ts` — строки 292–300 файла `src/frontend/views/context/SearchItemContext.tsx`, они входят в `b.ts` (`263–303` того же файла).
Прогон листа: a.ts:1 duplicate [signature] — кода из ожидания движок не эмитит.
Ожидание: [{"path":"b.ts","line":30,"code":"duplicatedPart"}].

Каталог: часть обязана быть записана в `parts` (`partials` в `expected.json`); сегодня в каталоге частей нет — движок печатает duplicate вместо duplicatedPart.

Прогон листа правилом: a.ts:1:duplicate [signature] (статус: gap).

## Правки против 100 % совпадения

- `b.ts` — в копии `handleReplaceDone` локаль `message` переименована в `incoming` (обе проверки `incoming.type`). Часть остаётся частью того же канона, побайтового повтора `a.ts` нет.
