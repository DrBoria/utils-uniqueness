# NOT_Duplicates/duplicates/ast

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/components/molecules | `Select/index.tsx:52` | `handleSelectOption` |
| `b.ts` | packages/components/molecules | `Select/index.tsx:91` | `handleClickOutside` |

Наблюдение прогона правила по стенду: находки нет: пара сравнивалась, confidence 0.38 (signature 0.37, structure 0.32, ast 0.43, controlFlow 0.40), ниже порога warn 0.65.

Ожидание: тишина — пара в находки не попала (знаки ниже порога либо снята фильтром).

Прогон листа правилом: находок нет (статус: ok).
