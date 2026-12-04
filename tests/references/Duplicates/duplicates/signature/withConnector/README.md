# Duplicates/duplicates/signature/withConnector

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/vscode-extension-devtool-mcp | `src/stores/mobx/actions.ts:131` | `withConnector` |
| `b.ts` | packages/vscode-extension-devtool-mcp | `src/stores/mobx/search.ts:66` | `withConnector` |

Наблюдение прогона правила по стенду: duplicate 1.00 (signature 1.00, structure 1.00, ast 1.00, controlFlow 1.00).

Правило печатает одну находку на пару — со стороны app (`a.ts`); канонический `b.ts` остаётся ссылкой в `matches` каталога и отдельной строкой не флагается. Вложенная копия внутри `a.ts` даёт свою строку: она такая же настоящая, как внешняя.

Ожидание: `a.ts:1:duplicate [signature]`.

Прогон листа правилом: `a.ts:1:duplicate [signature]` (статус: ok).

## Правки против 100 % совпадения

- `b.ts` — локаль `obj` переименована в `parsed`, приведение записано как `{ [key: string]: unknown }` вместо `Record<string, unknown>`. Смысл тот же, побайтовой копии инициализатора больше нет.
