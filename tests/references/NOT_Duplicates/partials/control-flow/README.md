# NOT_Duplicates/partials/control-flow

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/components/molecules | `HtmlEditor/index.tsx:42` | `handleChange` |
| `b.ts` | packages/components/molecules | `HtmlEditor/index.tsx:49` | `handleSave` |

Наблюдение прогона правила по стенду: находки нет: пара сравнивалась, confidence 0.52 (signature 0.57, structure 0.53, ast 0.41, controlFlow 0.63), ниже порога warn 0.65.

Часть: `a.ts` — строки 42–47 файла `HtmlEditor/index.tsx`, они входят в `b.ts` (`49–54` того же файла).

Ожидание: тишина — пара в находки не попала (знаки ниже порога либо снята фильтром).

Прогон листа правилом: находок нет (статус: ok).
