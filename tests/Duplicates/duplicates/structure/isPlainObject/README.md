# Duplicates/duplicates/structure/isPlainObject

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/utils | `node/eslint-config.ts:64` | `isPlainObject` |
| `b.ts` | packages/utils | `node/file-index.ts:430` | `isPlainObject` |

Наблюдение прогона правила по стенду: duplicate 0.97 (signature 0.84, structure 1.00, ast 1.00, controlFlow 1.00).

Правило печатает одну находку на пару — со стороны app (`a.ts`); канонический `b.ts` остаётся ссылкой в `matches` каталога и отдельной строкой не флагается. Вложенная копия внутри `a.ts` даёт свою строку: она такая же настоящая, как внешняя.

Ожидание: `a.ts:1:duplicate [structure]`.

Прогон листа правилом: `a.ts:1:duplicate [structure]` (статус: ok).
