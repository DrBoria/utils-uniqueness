# NOT_Duplicates/groupOfDuplicates/structure

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/frontend/views/ResultsView.tsx:112` | `sortNodeChildren` |
| `b.ts` | apps/md-search | `src/frontend/views/ResultsView.tsx:39` | `findOrCreateFolder` |
| `c.ts` | packages/components/molecules | `Select/index.tsx:46` | `handleToggleDropdown` |
| `d.ts` | packages/components/molecules | `Select/index.tsx:58` | `handleClear` |

Наблюдение прогона правила по стенду: пара a/b — находки нет: пара сравнивалась, confidence 0.29 (signature 0.08, structure 0.56, ast 0.02, controlFlow 0.51), ниже порога warn 0.65; пара c/d — пары в каталоге прогона нет: движок её не сравнивал.

Ожидание: тишина — пара в находки не попала (знаки ниже порога либо снята фильтром).

Группа: каталог обязан не содержать группы из этих четырёх файлов (`groups: []` в `expected.json`); сегодня кластеров в каталоге нет, ожидание выполняется.

Прогон листа правилом: находок нет (статус: ok).
