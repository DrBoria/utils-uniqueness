# Duplicates/duplicates/ast/probeStatus

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/vscode-extension-devtool-mcp | `src/hub/hub.ts:86` | `probeStatus` |
| `b.ts` | packages/vscode-extension-devtool-mcp | `src/mcp/transport/errors.ts:137` | `checkExtensionStatus` |

Наблюдение прогона правила по стенду: similar 0.68 (signature 0.58, structure 0.67, ast 0.74, controlFlow 0.71) — ниже порога error 0.75.

Правило печатает одну находку на пару — со стороны app (`a.ts`); канонический `b.ts` остаётся ссылкой в `matches` каталога и отдельной строкой не флагается. Вложенная копия внутри `a.ts` даёт свою строку: она такая же настоящая, как внешняя.

Порог error не пройден, поэтому правило печатает `similar`.

Ожидание: `a.ts:1:similar [ast]`.

Прогон листа правилом: `a.ts:1:similar [ast]` (статус: ok).
