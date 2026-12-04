# NOT_Duplicates/partials/ast

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/components/molecules | `Select/index.tsx:66` | `handleKeyDown` |
| `b.ts` | packages/components/molecules | `Select/index.tsx:91` | `handleClickOutside` |

Наблюдение прогона правила по стенду: находки нет: пара сравнивалась, confidence 0.24 (signature 0.27, structure 0.30, ast 0.08, controlFlow 0.38), ниже порога warn 0.65.

Часть: `a.ts` — строки 66–86 файла `Select/index.tsx`, они входят в `b.ts` (`91–95` того же файла).

Ожидание: тишина — пара в находки не попала (знаки ниже порога либо снята фильтром).

Прогон листа правилом: находок нет (статус: ok).
