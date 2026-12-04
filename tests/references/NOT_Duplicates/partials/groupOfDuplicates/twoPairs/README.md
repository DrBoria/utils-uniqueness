# NOT_Duplicates/partials/groupOfDuplicates/twoPairs

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:292-300` | `handleReplaceDone` — часть `b.ts` |
| `b.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:263-303` | `replaceAll` |
| `c.ts` | apps/md-search | `src/frontend/views/ResultsView.tsx:39-67` | `findOrCreateFolder` — часть `d.ts` |
| `d.ts` | apps/md-search | `src/frontend/views/ResultsView.tsx:22-133` | `buildFileTree` |

Лист отвечает на вопрос «две пары "часть ⊂ целое" — это одна группа из четырёх?».
`a.ts` входит в `b.ts`, `c.ts` входит в `d.ts`, но это разные утилиты из разных мест приложения:
`replaceAll` живёт в контроллере поиска, `buildFileTree` — в построении дерева результатов.
Группы из четырёх здесь нет и быть не должно: движок обязан оставить две пары парами, а не
склеить их в один кластер по признаку «где-то есть часть».

Ожидание (из смысла примера, не из вывода): `a.ts` — копия куска `b.ts`, поэтому находка на
`a.ts:1`; `c.ts` — копия куска `d.ts`, поэтому находки на `c.ts:1` и `c.ts:7`; группы из четырёх
нет — `groups: []`. Поле `partials` намеренно не задано: части здесь настоящие, и когда движок
научится их писать, лист об этом не спорит — он спорит только с группой.

Прогон листа правилом: `a.ts:1:duplicate [signature]`, `c.ts:1:duplicate [signature]`,
`c.ts:7:duplicate [structure]`, каталог групп не содержит (статус: ok).

## Правки против 100 % совпадения

- `b.ts` — в копии `handleReplaceDone` локаль `message` → `incoming`.
- `d.ts` — в копии `findOrCreateFolder`: `existing` → `found`, параметр стрелки `child` → `entry`, `safeAbsolutePath` записан через отрицание, свойства `newFolder` переставлены.
- Обе пары «часть ⊂ целое» на месте, `groups` пуст — новых находок правки не дают.
