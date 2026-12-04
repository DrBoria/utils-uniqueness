# NOT_Duplicates/partials/signature

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/components/atoms | `DivInput/index.tsx:110` | `handleInput` |
| `b.ts` | packages/components/atoms | `DivInput/index.tsx:118` | `handleFocus` |

Наблюдение прогона правила по стенду: находки нет: пара сравнивалась, confidence 0.14 (signature 0.38, structure 0.15, ast 0.07, controlFlow 0.06), ниже порога warn 0.65.

Часть: `a.ts` — строки 110–116 файла `DivInput/index.tsx`, они входят в `b.ts` (`118–120` того же файла).

Ожидание: тишина — пара в находки не попала (знаки ниже порога либо снята фильтром).

Прогон листа правилом: находок нет (статус: ok).
