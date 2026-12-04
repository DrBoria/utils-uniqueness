# Duplicates/duplicates/structure/relPosix

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/utils | `node/files.ts:143` | `relPosix` |
| `b.ts` | packages/utils | `node/references.ts:195` | `posix` |

Наблюдение прогона правила по стенду: duplicate 0.99 (signature 0.95, structure 1.00, ast 1.00, controlFlow 1.00).

Правило печатает одну находку на пару — со стороны app (`a.ts`); канонический `b.ts` остаётся ссылкой в `matches` каталога и отдельной строкой не флагается. Вложенная копия внутри `a.ts` даёт свою строку: она такая же настоящая, как внешняя.

Ожидание: `a.ts:1:duplicate [structure]`.

Прогон листа правилом: `a.ts:1:duplicate [structure]` (статус: ok).
