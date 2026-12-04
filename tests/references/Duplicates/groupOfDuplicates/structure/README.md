# Duplicates/groupOfDuplicates/structure

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/backend/search/services/CacheService.ts:402` | `removeRecursive` |
| `b.ts` | apps/md-search | `src/backend/searchController/SearchCache.ts:349` | `clearRecursive` |
| `c.ts` | apps/md-search | `src/backend/searchController/SearchCache.ts:396` | `findLeafNodes` |
| `d.ts` | apps/md-search | `src/backend/search/services/CacheService.ts:479` | `findLeafNodes` |

Наблюдение прогона правила по стенду: пара a/b — duplicate 0.94 (signature 0.93, structure 1.00, ast 0.85, controlFlow 1.00); пара c/d — пары в каталоге прогона нет: движок её не сравнивал.

Прогон листа: a.ts:1 duplicate [structure] — кода из ожидания движок не эмитит.
Ожидание: [{"path":"a.ts","line":1,"code":"groupOfDuplicates"},{"path":"b.ts","line":1,"code":"groupOfDuplicates"},{"path":"c.ts","line":1,"code":"groupOfDuplicates"},{"path":"d.ts","line":1,"code":"groupOfDuplicates"}].

Группа: каталог обязан хранить одну группу из этих четырёх файлов (`groups` в `expected.json`); сегодня каталог кластеров не содержит — эту половину ожидания движок не выполняет.

Прогон листа правилом: a.ts:1:duplicate [structure] (статус: gap).

## Правки против 100 % совпадения

- `d.ts` — локаль цикла `child` переименована в `descendant` (оба использования). `findLeafNodes` делает то же самое, признак `structure` тот же; побайтовой копии `c.ts` больше нет.
