# Duplicates/duplicates/ast/fillStyles

Все файлы — реальные сущности, вырезанные построчно из репозитория без правок.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | packages/components | `molecules/ScorePanel/styles.ts:37` | `Fill` |
| `b.ts` | packages/components | `shared/report-ui/DecisionPanel.styles.ts:31` | `Fill` |

Наблюдение прогона правила по стенду: duplicate 0.81 (signature 0.71, structure 0.77, ast 0.93, controlFlow 0.77).

Правило печатает одну находку на пару — со стороны app (`a.ts`); канонический `b.ts` остаётся ссылкой в `matches` каталога и отдельной строкой не флагается. Вложенная копия внутри `a.ts` даёт свою строку: она такая же настоящая, как внешняя.

Строка указывает на строку 4 — движок сравнивает вложенную стрелку `({ $score }) => ...` внутри шаблона, а не сам `export const Fill`.

Ожидание: `a.ts:4:duplicate [ast]`.

Прогон листа правилом: `a.ts:4:duplicate [ast]` (статус: ok).
