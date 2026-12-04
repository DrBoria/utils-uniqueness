# Эталоны utils-uniqueness

Каждый лист — реальный код из репозитория, вырезанный построчно (`sed -n from,to p`) без правок:
файлы `a.ts`/`b.ts`/`c.ts`/`d.ts` — это сущности, которые правило индексирует в прогоне по стенду.
`expected.json` — ожидание по скиллу тестирования, `README.md` листа — стенд, `путь:строка` каждой сущности,
наблюдение прогона по стенду и фактический прогон листа.

## Стенды прогона

| стенд | каталог репозитория | файлов в области индекса |
| --- | --- | --- |
| md-search | `apps/md-search` | 71 |
| atoms | `packages/components/atoms` | 70 |
| molecules | `packages/components/molecules` | 47 |

Прогон: `eslint --config <плоский конфиг> --format json <стенд>`, cwd — корень репозитория, `root` — каталог стенда,
`indexPath`/`exportPath` — во временном каталоге; каталог прогона (`utils-catalog.json`) даёт пары со знаками.

## Листы (27)

| лист |
| --- |
| `Duplicates/duplicates/control-flow` |
| `Duplicates/duplicates/signature` |
| `Duplicates/duplicates/structure` |
| `Duplicates/groupOfDuplicates/control-flow` |
| `Duplicates/groupOfDuplicates/signature` |
| `Duplicates/groupOfDuplicates/structure` |
| `Duplicates/partials/ast` |
| `Duplicates/partials/control-flow` |
| `Duplicates/partials/signature` |
| `Duplicates/partials/structure` |
| `Index/incremental` |
| `Index/misconfigured` |
| `Index/removed` |
| `Index/scope` |
| `Index/stale` |
| `NOT_Duplicates/duplicates/ast` |
| `NOT_Duplicates/duplicates/control-flow` |
| `NOT_Duplicates/duplicates/signature` |
| `NOT_Duplicates/duplicates/structure` |
| `NOT_Duplicates/groupOfDuplicates/ast` |
| `NOT_Duplicates/groupOfDuplicates/control-flow` |
| `NOT_Duplicates/groupOfDuplicates/signature` |
| `NOT_Duplicates/groupOfDuplicates/structure` |
| `NOT_Duplicates/partials/ast` |
| `NOT_Duplicates/partials/control-flow` |
| `NOT_Duplicates/partials/signature` |
| `NOT_Duplicates/partials/structure` |

`Duplicates/` — правило обязано флагать; `NOT_Duplicates/` — тот же левый файл, правая сторона переписана,
ожидается тишина; `Index/` — сценарии переиспользования индекса (`scope`, `incremental`, `stale`, `removed`,
`misconfigured`).

## Чего нет и почему

- `Duplicates/duplicates/ast` и `Duplicates/groupOfDuplicates/ast` — нет реального примера, воспроизводимого в
  изоляции: единственные пары с доминирующим `ast` (0.73–0.84) — анонимные стрелки внутри объектного литерала
  (`SearchReplaceViewProvider.ts` `start`/`stop`/`result`/`done`) и styled-шаблонов (`atoms/Separator/styles.ts`,
  `atoms/StatusText/styles.ts`). Такая сущность не вырезается в отдельный файл без обёртки (обёртка меняет
  разбор: `Expression expected`), а в обёртке `ast` уступает `signature`/`structure`.
- `Duplicates/partials/groupOfDuplicates/ast` и `Duplicates/partials/groupOfDuplicates/*` — нет реального примера:
  в стендах нет четырёх сущностей, у которых повторяется одна и та же часть тела.
- `NOT_Duplicates/partials/groupOfDuplicates/*` — нет реального примера: пара, где часть дублируется только
  попарно (a=b, c=d) и группы из четырёх нет, в стендах не встретилась; найденный кандидат
  (`escapeRegExp` × 2 + `findLeafNodes` × 2, `apps/md-search`) в изоляции флагается как `duplicate`.
