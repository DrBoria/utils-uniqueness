# Duplicates/partials/signature

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:121` | `setReplace` |
| `b.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:57` | `useSearchItemController` |

Наблюдение прогона правила по стенду: находки нет: пара сравнивалась, confidence 0.06 (signature 0.05, structure 0.07, ast 0.06, controlFlow 0.06), ниже порога warn 0.65.

Часть: `a.ts` — строки 121–137 файла `src/frontend/views/context/SearchItemContext.tsx`, они входят в `b.ts` (`57–322` того же файла).
Прогон листа: двенадцать находок duplicate/similar (b.ts — весь хук, вложенные сущности), в том числе b.ts:65 duplicate [signature] — кода из ожидания движок не эмитит.
Ожидание: [{"path":"b.ts","line":65,"code":"duplicatedPart"}].

Каталог: часть обязана быть записана в `parts` (`partials` в `expected.json`); сегодня в каталоге частей нет — движок печатает duplicate вместо duplicatedPart.

Прогон листа правилом: a.ts:1:duplicate [signature] a.ts:6:duplicate [structure] a.ts:6:similar [structure] b.ts:143:duplicate [structure] b.ts:149:duplicate [structure] b.ts:163:duplicate [structure] b.ts:170:duplicate [structure] b.ts:53:similar [controlFlow] b.ts:65:duplicate [signature] b.ts:70:duplicate [structure] b.ts:87:duplicate [structure] b.ts:92:duplicate [structure] (статус: gap).

## Правки против 100 % совпадения

- `b.ts` — в копии `setReplace` (строка 65) локаль `isActiveLevel` → `isAtActiveLevel`, `newLevels` → `levels`, сравнение в обратном порядке; в `setInclude` (87) и `setExclude` (105) сравнение тоже записано наоборот (`levelIndex === …`), в `toggleMatchCase`/`toggleWholeWord`/`toggleRegex` — ещё три разных, но равносильных записи той же проверки. Часть и её строка (65) не меняются.

## Ожидание по документу

- §6 item 11: вложенная запись `b.ts:65` (`setReplace` внутри `b.ts:1`) против
  `a.ts:1` даёт `duplicatedPart` на `b.ts:65` (изолированный `signature`
  `0.500000`).
- §6 item 11 + §6 item 10: две вложенные сёстры `b.ts:87` (`setInclude`) и
  `b.ts:105` (`setExclude`) — обычная пара; изолированный `signature` даёт
  `0.427778` ≥ 0.41 → `duplicate` на `b.ts:87`. Прежнее ожидание эту вторую
  находку не называло.

## Политика листа

`eslint.config.cjs` листа перекрывает дефолт продукта (skill testing; §5.0 —
веса категорий не ренормализуются): изолирован признак `signature` —
`weights: { signature: 1, structure: 0, ast: 0, "control-flow": 0 }`, порог
`0.41` (дефолт UU, §5). Изолированный `signature` даёт `b.ts:65` 0.500000 и
`b.ts:87` 0.427778, ближайшая следующая пара — 0.402778. Дефолтная политика
продукта не меняется.
