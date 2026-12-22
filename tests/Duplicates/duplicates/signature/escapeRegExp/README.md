# Duplicates/duplicates/signature/escapeRegExp

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/backend/search/services/CacheService.ts:674` | `escapeRegExp` |
| `b.ts` | apps/md-search | `src/backend/searchController/SearchCache.ts:494` | `escapeRegExp` |

Наблюдение прогона правила по стенду: duplicate 1.00 (signature 1.00, structure 1.00, ast 1.00, controlFlow 1.00).

Правило печатает одну находку на пару — со стороны app (`a.ts`); канонический `b.ts` остаётся ссылкой в `matches` каталога и отдельной строкой не флагается. Вложенная копия внутри `a.ts` даёт свою строку: она такая же настоящая, как внешняя.

Ожидание: `a.ts:1:duplicate [signature]`.

Прогон листа правилом: `a.ts:1:duplicate [signature]` (статус: ok).

## Правки против 100 % совпадения

- `b.ts` — параметр `string` переименован в `value` (и в теле функции). Тип, тело и признак `signature` те же, пара остаётся duplicate; тексты функций больше не совпадают побайтово.
