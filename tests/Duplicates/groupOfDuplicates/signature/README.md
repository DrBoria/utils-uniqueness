# Duplicates/groupOfDuplicates/signature

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:97` | `setFind` |
| `b.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:121` | `setReplace` |
| `c.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:143` | `setInclude` |
| `d.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:161` | `setExclude` |

Наблюдение прогона правила по стенду: пара a/b — находки нет: пара сравнивалась, confidence 0.26 (signature 0.29, structure 0.37, ast 0.06, controlFlow 0.41), ниже порога warn 0.65; пара c/d — duplicate 0.90 (signature 0.79, structure 1.00, ast 0.79, controlFlow 1.00), доминирующий признак structure.

Expectation: ONE finding at `a.ts:1` — one `groupOfDuplicates` message whose text lists
`setReplace` (`b.ts:1`), `setInclude` (`c.ts:1`) and `setExclude` (`d.ts:1`). The pairs
inside the group are not findings of their own.

## Правки против 100 % совпадения

- `c.ts` — `isActiveLevel` → `isCurrentLevel`, сравнение в обратном порядке; `d.ts` — `isActiveLevel` → `isSelectedLevel`, сравнение в скобках. Значения те же, строки из `b.ts` больше нигде не повторяют побайтово.
