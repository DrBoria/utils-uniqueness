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

## Листы (58)

| вид | `Duplicates/` | `Non_Duplicates/` |
| --- | --- | --- |
| `duplicates` | `ast`, `control-flow`, `signature`, `structure` | `ast`, `control-flow`, `signature`, `structure` |
| `groupOfDuplicates` | `ast`, `control-flow`, `signature`, `structure` | `ast`, `control-flow`, `signature`, `structure`, `twoPairs` |
| `partials` | `ast`, `control-flow`, `signature`, `structure`, `groupOfDuplicates/signature` | `ast`, `control-flow`, `signature`, `structure`, `groupOfDuplicates/twoPairs` |

`Duplicates/` — правило обязано флагать; `Non_Duplicates/` — тот же левый файл, правая сторона переписана,
ожидается тишина; `Fixtures/Index/` — сценарии переиспользования индекса (`outside-root`, `rerun`, `stale-cache`).