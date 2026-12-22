# Duplicates/groupOfDuplicates/control-flow

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:180` | `toggleViewMode` |
| `b.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:199` | `toggleMatchCase` |
| `c.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:219` | `toggleWholeWord` |
| `d.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:239` | `toggleRegex` |

Наблюдение прогона правила по стенду: пара a/b — находки нет: пара сравнивалась, confidence 0.31 (signature 0.32, structure 0.51, ast 0.07, controlFlow 0.41), ниже порога warn 0.65; пара c/d — duplicate 0.87 (signature 0.84, structure 0.90, ast 0.81, controlFlow 0.93), доминирующий признак controlFlow.

Expectation: ONE finding at `a.ts:1` — one `groupOfDuplicates` message whose text lists
`toggleMatchCase` (`b.ts:1`), `toggleWholeWord` (`c.ts:1`) and `toggleRegex` (`d.ts:1`).
The pairs inside the group are not findings of their own.

## Правки против 100 % совпадения

- `c.ts` — локаль `isActiveLevel` → `isCurrentLevel`, сравнение записано в обратном порядке (`levelIndex === global.values.searchInResults`); `d.ts` — `isActiveLevel` → `isSelectedLevel`, сравнение в скобках (`(global.values.searchInResults === levelIndex)`). Значения те же, побайтового повтора `isActiveLevel` из `b.ts` нет.

## Ожидание по документу

- §6 item 10: класс — транзитивное замыкание совпавших пар, находка
  `groupOfDuplicates` — на первой записи класса. При изолированном `control-flow`
  пары `(2,3)`, `(2,4)`, `(3,4)` дают `0.666667`, пары с `a.ts` — `0.222222` →
  класс `{2, 3, 4}` → якорь `b.ts:1` (`toggleMatchCase`), участники
  `toggleWholeWord` (`c.ts:1`) и `toggleRegex` (`d.ts:1`). Прежнее ожидание
  (`a.ts:1` и анонимные стрелки `c.ts#toggleWholeWord:8`, `d.ts#toggleRegex:7`)
  противоречило §6 item 10 и §2.6 (анонимная стрелка — не кусок).

## Политика листа

`eslint.config.cjs` листа перекрывает дефолт продукта (skill testing; §5.0 —
веса категорий не ренормализуются): изолирован признак `control-flow` —
`weights: { "control-flow": 1, signature: 0, structure: 0, ast: 0 }`, порог `0.41`
(дефолт UU, §5). Изолированный `control-flow` даёт парам класса `0.666667`,
парам с `a.ts` — `0.222222`. Дефолтная политика продукта не меняется.
