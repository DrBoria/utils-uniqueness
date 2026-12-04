# NOT_Duplicates/groupOfDuplicates/ast

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/components/molecules | `Select/index.tsx:52` | `handleSelectOption` |
| `b.ts` | packages/components/molecules | `Select/index.tsx:91` | `handleClickOutside` |
| `c.ts` | packages/components/molecules | `ScorePanel/index.tsx:20` | `score` |
| `d.ts` | packages/components/molecules | `ScorePanel/index.tsx:23` | `share` |

Наблюдение прогона правила по стенду: пара a/b — находки нет: пара сравнивалась, confidence 0.38 (signature 0.37, structure 0.32, ast 0.43, controlFlow 0.40), ниже порога warn 0.65; пара c/d — находки нет: пара сравнивалась, confidence 0.48 (signature 0.93, structure 0.35, ast 0.30, controlFlow 0.54), ниже порога warn 0.65.

Ожидание: тишина — пара в находки не попала (знаки ниже порога либо снята фильтром).

Группа: каталог обязан не содержать группы из этих четырёх файлов (`groups: []` в `expected.json`); сегодня кластеров в каталоге нет, ожидание выполняется.

Прогон листа правилом: находок нет (статус: ok).
