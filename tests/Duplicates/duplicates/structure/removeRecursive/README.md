# Duplicates/duplicates/structure/removeRecursive

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/backend/search/services/CacheService.ts:402` | `removeRecursive` |
| `b.ts` | apps/md-search | `src/backend/searchController/SearchCache.ts:349` | `clearRecursive` |

Наблюдение прогона правила по стенду: duplicate 0.94 (signature 0.93, structure 1.00, ast 0.85, controlFlow 1.00).

Правило печатает одну находку на пару — со стороны app (`a.ts`); канонический `b.ts` остаётся ссылкой в `matches` каталога и отдельной строкой не флагается. Вложенная копия внутри `a.ts` даёт свою строку: она такая же настоящая, как внешняя.

Ожидание: `a.ts:1:duplicate [structure]`.

Прогон листа правилом: `a.ts:1:duplicate [structure]` (статус: ok).
