# NOT_Duplicates/groupOfDuplicates/signature

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/components/atoms | `DivInput/index.tsx:118` | `handleFocus` |
| `b.ts` | packages/components/atoms | `DivInput/index.tsx:122` | `handleBlur` |
| `c.ts` | packages/components/atoms | `Calendar/index.tsx:15` | `getWeekdayLabels` |
| `d.ts` | packages/components/atoms | `Calendar/index.tsx:25` | `getCalendarCells` |

Наблюдение прогона правила по стенду: пара a/b — находки нет: пара сравнивалась, confidence 0.97 (signature 0.86, structure 1.00, ast 1.00, controlFlow 1.00), выше порога warn 0.65, но пара отклонена гейтами движка; пара c/d — находки нет: пара сравнивалась, confidence 0.37 (signature 0.10, structure 0.58, ast 0.27, controlFlow 0.49), ниже порога warn 0.65.

Ожидание: тишина — пара в находки не попала (знаки ниже порога либо снята фильтром).

Группа: каталог обязан не содержать группы из этих четырёх файлов (`groups: []` в `expected.json`); сегодня кластеров в каталоге нет, ожидание выполняется.

Прогон листа правилом: находок нет (статус: ok).
