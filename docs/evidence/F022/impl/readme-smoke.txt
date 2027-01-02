# F022 README smoke（默认端口 3000：npm run web -- --rates examples/web-sample-rates.json）
# generated: 2027-01-02T14:14:06Z
stdout: ledger-web: serving http://127.0.0.1:3000 (entries=12, base=CNY)

===== README API: GET /api/meta =====
$ curl http://127.0.0.1:3000/api/meta
{"base":"CNY","entryCount":12,"categories":["交通","娱乐","工资","餐饮"],"currencies":["CNY","JPY","USD"]}

[status=200]

===== README API: GET /api/summary =====
$ curl http://127.0.0.1:3000/api/summary
{"byCategory":{"交通":145.04000000000002,"娱乐":191.928,"工资":30000,"餐饮":140.3},"total":30477.268,"byCurrency":{"CNY":{"amount":12110.5,"baseAmount":12110.5},"JPY":{"amount":4500,"baseAmount":225},"USD":{"amount":2519.6899999999996,"baseAmount":18141.768}}}

[status=200]

===== README API: GET /api/entries?category=餐饮&sort=desc =====
$ curl http://127.0.0.1:3000/api/entries?category=%E9%A4%90%E9%A5%AE&sort=desc
{"entries":[{"category":"餐饮","amount":6.5,"currency":"USD"},{"category":"餐饮","amount":800,"currency":"JPY"},{"category":"餐饮","amount":35.5,"currency":"CNY"},{"category":"餐饮","amount":18,"currency":"CNY"}]}

[status=200]

===== README 新增账目 curl 示例 =====
$ curl -X POST http://127.0.0.1:3000/api/entries -H content-type: application/json -d {"category":"交通","amount":"45.5","currency":"CNY","note":"打车"}
{"entry":{"category":"交通","amount":45.5,"currency":"CNY","note":"打车"}}

[status=201]

===== README 新增后 /api/summary（total 30477.268 → 30522.768） =====
$ curl http://127.0.0.1:3000/api/summary
{"byCategory":{"交通":190.54000000000002,"娱乐":191.928,"工资":30000,"餐饮":140.3},"total":30522.768,"byCurrency":{"CNY":{"amount":12156,"baseAmount":12156},"JPY":{"amount":4500,"baseAmount":225},"USD":{"amount":2519.6899999999996,"baseAmount":18141.768}}}

[status=200]

===== README GET /api/entries?index=1（含新增行 index=12） =====
$ curl http://127.0.0.1:3000/api/entries?index=1
{"entries":[{"index":1,"category":"交通","amount":12,"currency":"CNY"},{"index":10,"category":"餐饮","amount":18,"currency":"CNY"},{"index":5,"category":"交通","amount":3.2,"currency":"USD"},{"index":0,"category":"餐饮","amount":35.5,"currency":"CNY"},{"index":6,"category":"餐饮","amount":800,"currency":"JPY"},{"index":7,"category":"娱乐","amount":45,"currency":"CNY"},{"index":12,"category":"交通","amount":45.5,"currency":"CNY","note":"打车"},{"index":2,"category":"餐饮","amount":6.5,"currency":"USD"},{"index":11,"category":"娱乐","amount":9.99,"currency":"USD"},{"index":3,"category":"娱乐","amount":1500,"currency":"JPY"},{"index":9,"category":"交通","amount":2200,"currency":"JPY"},{"index":4,"category":"工资","amount":12000,"currency":"CNY"},{"index":8,"category":"工资","amount":2500,"currency":"USD"}]}

[status=200]

===== README 编辑 curl 示例（PATCH /api/entries/0 + expect 快照） =====
$ curl -X PATCH http://127.0.0.1:3000/api/entries/0 -H content-type: application/json -d {"amount":"45.5","note":"午餐","expect":{"category":"餐饮","amount":35.5,"currency":"CNY","note":""}}
{"entry":{"category":"餐饮","amount":45.5,"currency":"CNY","note":"午餐"}}

[status=200]

===== README PATCH 后 /api/entries?index=1 index 0 新值 =====
$ curl http://127.0.0.1:3000/api/entries?index=1
{"entries":[{"index":1,"category":"交通","amount":12,"currency":"CNY"},{"index":10,"category":"餐饮","amount":18,"currency":"CNY"},{"index":5,"category":"交通","amount":3.2,"currency":"USD"},{"index":6,"category":"餐饮","amount":800,"currency":"JPY"},{"index":7,"category":"娱乐","amount":45,"currency":"CNY"},{"index":0,"category":"餐饮","amount":45.5,"currency":"CNY","note":"午餐"},{"index":12,"category":"交通","amount":45.5,"currency":"CNY","note":"打车"},{"index":2,"category":"餐饮","amount":6.5,"currency":"USD"},{"index":11,"category":"娱乐","amount":9.99,"currency":"USD"},{"index":3,"category":"娱乐","amount":1500,"currency":"JPY"},{"index":9,"category":"交通","amount":2200,"currency":"JPY"},{"index":4,"category":"工资","amount":12000,"currency":"CNY"},{"index":8,"category":"工资","amount":2500,"currency":"USD"}]}

[status=200]

===== README 陈旧 expect → 409 conflict =====
$ curl -X PATCH http://127.0.0.1:3000/api/entries/0 -H content-type: application/json -d {"amount":"50","expect":{"amount":35.5}}
{"error":{"message":"entry changed since last read","code":"conflict"}}

[status=409]

===== README 非法金额 abc → 400 parseMoney =====
$ curl -X PATCH http://127.0.0.1:3000/api/entries/0 -H content-type: application/json -d {"amount":"abc"}
{"error":{"message":"parseMoney: invalid numeric format in \"abc\"","code":"bad_request"}}

[status=400]

===== README DELETE curl 示例（expect 匹配） =====
$ curl -X DELETE http://127.0.0.1:3000/api/entries/0 -H content-type: application/json -d {"expect":{"category":"餐饮","amount":45.5,"currency":"CNY","note":"午餐"}}
{"removed":{"category":"餐饮","amount":45.5,"currency":"CNY","note":"午餐"}}

[status=200]

===== README DELETE 后 /api/meta（entryCount 13 → 12） =====
$ curl http://127.0.0.1:3000/api/meta
{"base":"CNY","entryCount":12,"categories":["交通","娱乐","工资","餐饮"],"currencies":["CNY","JPY","USD"]}

[status=200]

--- 页面常驻提示与空态文案（GET / 与 /app.js）---
HTML contains 常驻提示: 1
app.js contains 空态文案: 1
stdout: ledger-web: serving http://127.0.0.1:3000 (entries=12, base=CNY)

===== 重启后 GET /api/meta（Q1=1A 内存语义：回到 CSV 装载态 entryCount=12） =====
$ curl http://127.0.0.1:3000/api/meta
{"base":"CNY","entryCount":12,"categories":["交通","娱乐","工资","餐饮"],"currencies":["CNY","JPY","USD"]}

[status=200]

===== 重启后 GET /api/summary（total=30477.268 回到基线） =====
$ curl http://127.0.0.1:3000/api/summary
{"byCategory":{"交通":145.04000000000002,"娱乐":191.928,"工资":30000,"餐饮":140.3},"total":30477.268,"byCurrency":{"CNY":{"amount":12110.5,"baseAmount":12110.5},"JPY":{"amount":4500,"baseAmount":225},"USD":{"amount":2519.6899999999996,"baseAmount":18141.768}}}

[status=200]

# done
