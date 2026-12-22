# Duplicates/partials/ast

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/frontend/views/SearchReplaceViewLayout.tsx:44` | `findOrCreateFolder` |
| `b.ts` | apps/md-search | `src/frontend/views/SearchReplaceViewLayout.tsx:36` | `buildFileTree` |

Наблюдение прогона правила по стенду: находки нет: пара сравнивалась, confidence 0.18 (signature 0.22, structure 0.20, ast 0.13, controlFlow 0.20), ниже порога warn 0.65.

Часть: `a.ts` — строки 44–70 файла `src/frontend/views/SearchReplaceViewLayout.tsx`, они входят в `b.ts` (`36–155` того же файла).

Ожидание: [{"path":"b.ts","line":9,"code":"duplicatedPart"}].

Каталог: часть обязана быть записана в `parts` (`partials` в `expected.json`); сегодня в каталоге частей нет — движок печатает duplicate вместо duplicatedPart.

Прогон листа правилом: a.ts:1:duplicate [signature] a.ts:7:duplicate [structure] (статус: gap).

## Правки против 100 % совпадения

- `b.ts` — в копии `findOrCreateFolder`: `existing` → `found`, параметр стрелки `child` → `entry`, условие `safeAbsolutePath` записано через отрицание (`!parent.absolutePath || parent.absolutePath.endsWith('/')`), свойства `newFolder` переставлены (объект стал на строку длиннее — на находку `b.ts:9` это не влияет, она выше). Пара сравнивается по-прежнему: `a.ts:1` и `a.ts:7`.

## Ожидание по документу

- §6 item 11: `duplicatedPart` — внутренняя запись пары; пара `a.ts:1` ↔
  `b.ts:9` (вложенная `findOrCreateFolder` внутри `buildFileTree`) даёт
  `duplicatedPart` на `b.ts:9` (изолированный `ast` 0.791667).
- §6 item 11 + §6 item 10: две вложенные записи-соседа `b.ts:80` и `b.ts:103`
  (`sortNodeChildren`, обе внутри `b.ts:1`) образуют обычную пару; изолированный
  `ast` даёт `0.571429` ≥ 0.41 → находка `duplicate` на записи A `b.ts:80`.
  Прежнее ожидание эту вторую находку не называло.

## Политика листа

`eslint.config.cjs` листа перекрывает дефолт продукта (skill testing; §5.0 —
веса категорий не ренормализуются): изолирован признак `ast` —
`weights: { ast: 1, signature: 0, structure: 0, "control-flow": 0 }`, порог
`0.41` (дефолт UU, §5). Дефолтная политика продукта не меняется.
