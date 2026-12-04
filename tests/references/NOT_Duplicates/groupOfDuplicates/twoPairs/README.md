# NOT_Duplicates/groupOfDuplicates/twoPairs

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/backend/search/services/CacheService.ts:674` | `escapeRegExp` |
| `b.ts` | apps/md-search | `src/backend/searchController/SearchCache.ts:494` | `escapeRegExp` (копия) |
| `c.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:143` | `setInclude` |
| `d.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:161` | `setExclude` |

Лист отвечает на вопрос «две пары — это группа из четырёх?»: `a.ts` = `b.ts` (побайтово
один `escapeRegExp` в двух файлах), `c.ts` = `d.ts` (дубль 0.90 по structure), но `a.ts`
и `c.ts` — разные утилиты. Группы из четырёх здесь нет и быть не должно: движок обязан
оставить две пары отдельными, а не склеить их в один кластер.

Наблюдение прогона правила по стенду: `escapeRegExp` в `CacheService.ts` и `SearchCache.ts`
— duplicate 1.00 (signature 1.00, structure 1.00, ast 1.00, controlFlow 1.00);
`setInclude` и `setExclude` — duplicate 0.90 (signature 0.79, structure 1.00, ast 0.79,
controlFlow 1.00), доминирующий признак structure.

Ожидание: две пары дают находки на стороне app (`a.ts:1`, `c.ts:1`) плюс вложенную стрелку
того же файла (`c.ts:6`), а `groups` пуст — группы из четырёх нет.

Прогон листа правилом: `a.ts:1:duplicate [signature]`, `c.ts:1:duplicate [structure]`,
`c.ts:6:duplicate [structure]`, каталог групп не содержит (статус: ok).

## Правки против 100 % совпадения

- `b.ts` — параметр `string` → `value` в копии `escapeRegExp`.
- `c.ts` — `isActiveLevel` → `isCurrentLevel`, сравнение в обратном порядке; `d.ts` — `isActiveLevel` → `isSelectedLevel`, сравнение в скобках.
- Обе пары остаются парами (`a.ts:1`, `c.ts:1`, `c.ts:6`), группы из четырёх нет — правило молчит так же, как молчало.
