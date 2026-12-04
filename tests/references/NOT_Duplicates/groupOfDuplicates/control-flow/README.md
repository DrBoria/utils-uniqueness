# NOT_Duplicates/groupOfDuplicates/control-flow

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:97` | `setFind` |
| `b.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:121` | `setReplace` |
| `c.ts` | packages/components/molecules | `Select/index.tsx:66` | `handleKeyDown` |
| `d.ts` | packages/components/molecules | `Select/index.tsx:91` | `handleClickOutside` |

Наблюдение прогона правила по стенду: пара a/b — находки нет: пара сравнивалась, confidence 0.26 (signature 0.29, structure 0.37, ast 0.06, controlFlow 0.41), ниже порога warn 0.65; пара c/d — пары в каталоге прогона нет: движок её не сравнивал.

Ожидание: тишина — пара в находки не попала (знаки ниже порога либо снята фильтром).

Группа: каталог обязан не содержать группы из этих четырёх файлов (`groups: []` в `expected.json`); сегодня кластеров в каталоге нет, ожидание выполняется.

Прогон листа правилом: находок нет (статус: ok).
