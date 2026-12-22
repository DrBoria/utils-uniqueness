# Duplicates/partials/groupOfDuplicates/signature

Все файлы — реальные сущности, скопированные из репозитория (файлы целиком); правки против 100 % совпадения перечислены в конце.

| файл листа | репозиторий/стенд | источник | сущность |
| --- | --- | --- | --- |
| `a.ts` | пакет `vscode-extension-devtool-mcp` | `packages/vscode-extension-devtool-mcp/src/stores/redux/store.ts:1-140` | `createPlainAdapter` + Redux-обёртка — канон |
| `b.ts` | тот же пакет | `packages/vscode-extension-devtool-mcp/src/stores/zustand/store.ts:1-143` | копия `createPlainAdapter` (`40-91`) + Zustand-обёртка |
| `c.ts` | тот же пакет | `packages/vscode-extension-devtool-mcp/src/stores/apollo/store.ts:1-139` | копия `createPlainAdapter` (`40-91`) + Apollo-обёртка |
| `d.ts` | тот же пакет | `packages/vscode-extension-devtool-mcp/src/stores/mobx/store.ts:1-88` | срез `createPlainAdapter` (`36-59`: `recordChange` и список подписчиков) + MobX-обёртка |

Дублирование задокументировано в самом пакете — `packages/vscode-extension-devtool-mcp/src/stores/tools.ts:16-19`:

```ts
// `createPlainAdapter` is the shared base implementation, now duplicated into
// each framework folder that uses it (redux/zustand/apollo). Re-export the
// redux copy to keep the public name importable.
export { createPlainAdapter, type PlainAdapterOptions } from "./redux/store.ts"
```

Лист отвечает на вопрос «четыре адаптера с общим куском — это одна группа частей?».
`b.ts` и `c.ts` содержат `createPlainAdapter` построчно, `d.ts` — его середину; сверху у каждого
своя обёртка (`createZustandAdapter`, `createApolloAdapter`, `createMobxAdapter`). Движок обязан
назвать это одной группой из четырёх файлов, а три копии — частями канона.

Прогон листа: a.ts:40, a.ts:56, a.ts:83, b.ts:40, b.ts:56, b.ts:83, c.ts:56 — duplicate [signature],
a.ts:126 — similar [controlFlow]; кодов из ожидания движок не эмитит, каталог групп и частей пуст.

Ожидание: три части (`b.ts:40`, `c.ts:40`, `d.ts:36`) и одна группа из четырёх файлов —
`findings`, `groups` и `partials` в `expected.json`.

Группа и части: каталог обязан хранить одну группу `a.ts+b.ts+c.ts+d.ts` и три записи в `parts`;
сегодня каталог не содержит ни кластеров, ни частей — эту половину ожидания движок не выполняет.

Прогон листа правилом: a.ts:126:similar [controlFlow] a.ts:40:duplicate [signature] a.ts:56:duplicate [signature] a.ts:83:duplicate [signature] b.ts:40:duplicate [signature] b.ts:56:duplicate [signature] b.ts:83:duplicate [signature] c.ts:56:duplicate [signature] (статус: gap).

## Правки против 100 % совпадения

- `b.ts` — `listeners` → `subscribers`, параметр `recordChange` `actionName` → `action`, другой порядок свойств в литерале `adapter`, в интерфейсе `PlainAdapterOptions` член `name` перенесён в конец.
- `c.ts` — `listeners` → `watchers`, другой порядок свойств в инициализаторе `change` и в литерале `adapter`, в интерфейсе `getActions` стоит перед `subscribe`.
- `d.ts` — `listeners` → `observers`.
- Во всех трёх копиях параметр типа у `new Set<(…) => void>` назван по-разному (`next` / `entry` / `event`).

## Ожидание по документу

- uu-workflow §3.1, строка фильтра `shared-usages`: «нет общего импортированного
  поддерева, которое объяснило бы сходство | проходит». Все четыре файла листа
  импортируют одни и те же модули (`../../types.ts`, `./history.ts`), поэтому
  фильтр отклоняет все пары — находок нет, ожидание `findings: []`. Прежнее
  ожидание трёх `duplicatedPart` и группы из четырёх противоречило этому
  правилу.

## Политика листа

`eslint.config.cjs` листа перекрывает дефолт продукта (skill testing; §5.0 —
веса категорий не ренормализуются): изолирован признак `signature` —
`weights: { signature: 1, structure: 0, ast: 0, "control-flow": 0 }`, порог
`0.41` (дефолт UU, §5). Дефолтная политика продукта не меняется.
