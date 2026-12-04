# Duplicates/groupOfDuplicates/ast

**синтетика** (шаг 3 порядка выбора примера): написано вручную в стиле `apps/md-search`
(`src/frontend/views/context/SearchItemContext.tsx`) — публикация смены значения в мост
поиска. Реальной группы из 3+ функций, у которых `signals.ast` был бы максимумом, в
`reports/utils-catalog.json` нет: перебор всех пар `ast = 1.00` (и `ast` как самый сильный
признак) не дал ни одной клики из трёх и более сущностей, поэтому лист синтетический.

Что проверяет: четыре функции из разных модулей с одним и тем же деревом разбора —
одинаковые операторы в одинаковом порядке (`if` + ранний `return`, объявление объекта,
вызов с литералом, второй `if`, `for-of` с вызовом), — но с разными именами функций,
параметров и локальных переменных и разными строковыми литералами. Ни одна пара не является
побайтовой копией: текст отличается именами и литералом канала (`values`, `values:replace`,
`values:include`, `values:exclude`), при этом сигнал `ast` остаётся самым сильным.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | синтетика по `apps/md-search` | `src/frontend/views/context/SearchItemContext.tsx` (стиль) | `publishFindChange` |
| `b.ts` | синтетика по `apps/md-search` | там же (стиль) | `publishReplaceChange` |
| `c.ts` | синтетика по `apps/md-search` | там же (стиль) | `publishIncludeChange` |
| `d.ts` | синтетика по `apps/md-search` | там же (стиль) | `publishExcludeChange` |

Наблюдение прогона правила по стенду: все шесть пар — `duplicate` 0.91 (signature 0.65,
structure 1.00, **ast 0.90**, controlFlow 1.00); сильнейший признак пары — `ast`
(вес 0.35 против 0.30 у structure и 0.25 у controlFlow).

Ожидание: четыре строки `groupOfDuplicates` (по одной на файл, строка 1) и одна группа
`a.ts+b.ts+c.ts+d.ts` (`findings` и `groups` в `expected.json`).

Группа: при `proposeUtils: true` каталог хранит ровно один кластер
`a.ts#publishFindChange + b.ts#publishReplaceChange + c.ts#publishIncludeChange + d.ts#publishExcludeChange`
(confidence 0.91). Раннер `tests/references.test.ts` опции правилу не передаёт, поэтому
`proposeUtils` в нём по умолчанию `false` и `appClusters` в каталоге листа пуст — как и у
соседних листов `groupOfDuplicates`: половину ожидания про группу движок в этом прогоне не
выполняет. Парами лист согласен с ожиданием, строк отчёта utils-правило под ESLint не печатает
(`tests/references.test.ts` их и не читает), поэтому лист остаётся красным — это известный
разрыв движка, а не повод менять лист.

Прогон листа правилом: шесть пар `duplicate` (0.91, максимальный признак `ast`); кластер из
четырёх файлов есть в каталоге при `proposeUtils: true`.
