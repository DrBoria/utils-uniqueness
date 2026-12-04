# NOT_Duplicates/duplicates/signature

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/components/atoms | `Calendar/index.tsx:15` | `getWeekdayLabels` |
| `b.ts` | packages/components/atoms | `Calendar/index.tsx:25` | `getCalendarCells` |

Наблюдение прогона правила по стенду: находки нет: пара сравнивалась, confidence 0.37 (signature 0.10, structure 0.58, ast 0.27, controlFlow 0.49), ниже порога warn 0.65.

Ожидание: тишина — пара в находки не попала (знаки ниже порога либо снята фильтром).

Прогон листа правилом: находок нет (статус: ok).
