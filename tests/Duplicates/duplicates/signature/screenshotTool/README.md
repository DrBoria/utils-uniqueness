# Duplicates/duplicates/signature/screenshotTool

Все файлы — реальные сущности, вырезанные построчно из репозитория; правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/vscode-extension-devtool-mcp | `src/backend/screenshot.ts:14` | `registerScreenshotTool` |
| `b.ts` | packages/vscode-extension-devtool-mcp | `src/mcp/screenshot/index.ts:14` | `registerScreenshotTool` |

Наблюдение прогона правила по стенду: duplicate 1.00 (signature 1.00, structure 1.00, ast 1.00, controlFlow 1.00).

Правило печатает одну находку на пару — со стороны app (`a.ts`); канонический `b.ts` остаётся ссылкой в `matches` каталога и отдельной строкой не флагается. Вложенная копия внутри `a.ts` даёт свою строку: она такая же настоящая, как внешняя.

Строка `a.ts:23` — вложенная стрелка-обработчик `async ({ target, width, crop, window }) => {`, скопированная вместе с функцией.

Ожидание: `a.ts:1:duplicate [signature]`, `a.ts:23:duplicate [signature]`.

Прогон листа правилом: `a.ts:1:duplicate [signature]`, `a.ts:23:duplicate [signature]` (статус: ok).

## Правки против 100 % совпадения

- `b.ts` — текст ошибки «Screenshot failed: the host captured nothing» заменён на «…the host returned no image», а аргументы `getScreenshot` перечислены в другом порядке (`width`/`crop` перед `window`). Дерево и признак `signature` пары не меняются, побайтовой копии нет.
