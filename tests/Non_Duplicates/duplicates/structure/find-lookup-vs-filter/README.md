# structure · find-lookup-vs-filter

Synthetic sheet on the owner's "find vs filter" false positive. What it proves: a
lookup and a filter built from the same chain (`Object.keys(...)`, one predicate,
one comparison) share most CONSTRUCTS — the same calls, the same property access,
the same operator — so `structure` and `controlFlow` stay high. What refutes the
pair is the identity of the terminal call (`find` vs `filter`, an `ast` leaf), the
declared return (`string | undefined` vs `string[]`) and the body around it (a
lookup hands the found value straight back; a filter materialises the matches and
returns them).

- `a.ts` — `findKey(record, value)`, a `find` lookup as a single expression.
- `canon/b.ts` — `filterKeys(record, value)`, a `filter` that returns the hits.

Expected: no finding.

## Правка фикстуры и ожидание по документу

- Признак листа — `structure`. По документу (§4.2/§5: `structure` — мультимножество
  видов нормальной формы; §6 item 10) две формы с одинаковым мультимножеством
  `{RETURN, CALL}` — дубликат формы, а `Non_Duplicates` обязан молчать при
  расхождении проверяемого признака.
- Поэтому по правилу skill testing («`Non_Duplicates` … если фикстура — настоящий
  дубликат по документу, минимально меняем ФИКСТУРУ, чтобы проверяемый признак
  расходился») изменена фикстура: `canon/b.ts` записан циклом (`const hits:
  string[] = []; for (const key of Object.keys(record)) { if (record[key] ===
  value) hits.push(key); } return hits;`) вместо цепочки
  `Object.keys(record).filter(...)`. Мультимножество видов `structure` теперь
  `{VAR:2, LOOP{for-of}:1, BRANCH{if}:1, CALL:1, RETURN:1}` против `{RETURN:1,
  CALL:1}` у `a.ts`; изолированный `structure` даёт `0.222222` < 0.41 — лист
  молчит.

## Политика листа

`eslint.config.cjs` листа перекрывает дефолт продукта (skill testing; §5.0 —
веса категорий не ренормализуются): изолирован признак `structure` —
`weights: { structure: 1, signature: 0, ast: 0, "control-flow": 0 }`, порог
`0.41` (дефолт UU, §5). Дефолтная политика продукта не меняется.
