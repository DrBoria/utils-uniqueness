# Duplicates/duplicates/control-flow/iframeEvents

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/vscode-extension-devtool-mcp | `src/frontend/dom/events/click.ts:10` | `clickInIframe` |
| `b.ts` | packages/vscode-extension-devtool-mcp | `src/frontend/dom/events/scroll.ts:7` | `scrollInIframe` |

Наблюдение прогона правила по стенду: duplicate 0.89 (signature 0.90, structure 0.97, ast 0.77, controlFlow 0.97).

Правило печатает одну находку на пару — со стороны app (`a.ts`); канонический `b.ts` остаётся ссылкой в `matches` каталога и отдельной строкой не флагается. Вложенная копия внутри `a.ts` даёт свою строку: она такая же настоящая, как внешняя.

Ожидание: `a.ts:1:duplicate [controlFlow]`.

Прогон листа правилом: `a.ts:1:duplicate [controlFlow]` (статус: ok).
