# Duplicates/groupOfDuplicates/structure

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/backend/search/services/CacheService.ts:402` | `removeRecursive` |
| `b.ts` | apps/md-search | `src/backend/searchController/SearchCache.ts:349` | `clearRecursive` |
| `c.ts` | apps/md-search | `src/backend/searchController/SearchCache.ts:396` | `findLeafNodes` |
| `d.ts` | apps/md-search | `src/backend/search/services/CacheService.ts:479` | `findLeafNodes` |

Наблюдение прогона правила по стенду: пара a/b — duplicate 0.94 (signature 0.93, structure 1.00, ast 0.85, controlFlow 1.00); пара c/d — пары в каталоге прогона нет: движок её не сравнивал.

Expectation: ONE finding at `a.ts:1` — one `groupOfDuplicates` message whose text lists
`clearRecursive` (`b.ts:1`), `findLeafNodes` (`c.ts:1`) and `findLeafNodes` (`d.ts:1`).
The pairs inside the group are not findings of their own.

## Правки против 100 % совпадения

- `d.ts` — локаль цикла `child` переименована в `descendant` (оба использования). `findLeafNodes` делает то же самое, признак `structure` тот же; побайтовой копии `c.ts` больше нет.

## Ожидание по документу

- §6 item 10: класс из трёх и более записей — одна находка `groupOfDuplicates`;
  две независимые пары (`a = b`, `c = d`, `a ≠ c`) — две находки `duplicate`,
  группы нет. При изолированном `structure` пары `(1,2) 0.666667` и
  `(3,4) 0.625` — это два класса по две записи (`a.ts:1`, `c.ts:1`), кросс-пары
  `0.400000` ниже порога 0.41. Прежнее ожидание (группа из четырёх на `a.ts:1`)
  противоречило §6 item 10.

## Политика листа

`eslint.config.cjs` листа перекрывает дефолт продукта (skill testing; §5.0 —
веса категорий не ренормализуются): изолирован признак `structure` —
`weights: { structure: 1, signature: 0, ast: 0, "control-flow": 0 }`, порог
`0.41` (дефолт UU, §5). Дефолтная политика продукта не меняется.
