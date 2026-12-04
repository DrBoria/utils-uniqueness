# NOT_Duplicates/duplicates/structure

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/components/atoms | `DivInput/index.tsx:118` | `handleFocus` |
| `b.ts` | packages/components/atoms | `DivInput/index.tsx:122` | `handleBlur` |

Наблюдение прогона правила по стенду: находки нет: пара сравнивалась, confidence 0.97 (signature 0.86, structure 1.00, ast 1.00, controlFlow 1.00), выше порога warn 0.65, но пара отклонена гейтами движка.

Ожидание: тишина — пара в находки не попала (знаки ниже порога либо снята фильтром).

Прогон листа правилом: находок нет (статус: ok).
