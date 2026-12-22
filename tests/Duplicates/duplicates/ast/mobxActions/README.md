# Duplicates/duplicates/ast/mobxActions

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/vscode-extension-devtool-mcp | `src/stores/mobx/actions.ts:74` | `filterActions` |
| `b.ts` | packages/vscode-extension-devtool-mcp | `src/stores/mobx/actions.ts:84` | `searchActions` |

Наблюдение прогона правила по стенду: две пары: сами действия и их вложенные стрелки-обработчики; у внешней пары сильнее controlFlow (0.90 против ast 0.89), у вложенной — ast 0.86.

Правило печатает одну находку на пару — со стороны app (`a.ts`); канонический `b.ts` остаётся ссылкой в `matches` каталога и отдельной строкой не флагается. Вложенная копия внутри `a.ts` даёт свою строку: она такая же настоящая, как внешняя.

Строки `a.ts:2` — вложенные стрелки `(source, cursor, limit) => {`, скопированные вместе с действиями. Одна и та же пара даёт две строки, потому что движок нашёл две копии разной глубины.

Ожидание: `a.ts:1:duplicate [controlFlow]`, `a.ts:1:similar [controlFlow]`, `a.ts:2:duplicate [ast]`, `a.ts:2:similar [ast]`.

Прогон листа правилом: `a.ts:1:duplicate [controlFlow]`, `a.ts:1:similar [controlFlow]`, `a.ts:2:duplicate [ast]`, `a.ts:2:similar [ast]` (статус: ok).
