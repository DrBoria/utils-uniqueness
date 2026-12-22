# Duplicates/duplicates/control-flow/toggleMatchCase

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:199` | `toggleMatchCase` |
| `b.ts` | apps/md-search | `src/frontend/views/context/SearchItemContext.tsx:239` | `toggleRegex` |

Наблюдение прогона правила по стенду: duplicate 0.87 (signature 0.84, structure 0.91, ast 0.81, controlFlow 0.93), доминирующий признак controlFlow.

Правило печатает одну находку на пару — со стороны app (`a.ts`); канонический `b.ts` остаётся ссылкой в `matches` каталога и отдельной строкой не флагается. Вложенная копия внутри `a.ts` даёт свою строку: она такая же настоящая, как внешняя.

Строка `a.ts:7` — вложенная стрелка `global.setSearchLevels(prev => {`, тоже скопированная.

Ожидание: `a.ts:1:duplicate [controlFlow]`, `a.ts:7:duplicate [structure]`.

Прогон листа правилом: `a.ts:1:duplicate [controlFlow]`, `a.ts:7:duplicate [structure]` (статус: ok).

## Правки против 100 % совпадения

- `b.ts` — локаль `isActiveLevel` переименована в `isCurrentLevel`, само сравнение записано в обратном порядке (`levelIndex === global.values.searchInResults`). Значение то же, признак `controlFlow` тот же; побайтового повтора строки из `a.ts` больше нет.
