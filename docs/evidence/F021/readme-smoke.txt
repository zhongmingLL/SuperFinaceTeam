$ npm run web -- --rates examples/web-sample-rates.json
(stdout) 
> superfinaceteam@0.1.0 web
> node scripts/ledger-web.mjs --rates examples/web-sample-rates.json

ledger-web: serving http://127.0.0.1:3000 (entries=12, base=CNY)


$ curl -s http://127.0.0.1:3000/api/meta
{"base":"CNY","entryCount":12,"categories":["交通","娱乐","工资","餐饮"],"currencies":["CNY","JPY","USD"]}

$ curl -s http://127.0.0.1:3000/api/summary
{"byCategory":{"交通":145.04000000000002,"娱乐":191.928,"工资":30000,"餐饮":140.3},"total":30477.268,"byCurrency":{"CNY":{"amount":12110.5,"baseAmount":12110.5},"JPY":{"amount":4500,"baseAmount":225},"USD":{"amount":2519.6899999999996,"baseAmount":18141.768}}}

$ curl -s 'http://127.0.0.1:3000/api/entries?category=%E9%A4%90%E9%A5%AE&sort=desc'
{"entries":[{"category":"餐饮","amount":6.5,"currency":"USD"},{"category":"餐饮","amount":800,"currency":"JPY"},{"category":"餐饮","amount":35.5,"currency":"CNY"},{"category":"餐饮","amount":18,"currency":"CNY"}]}

$ curl -s -X POST http://127.0.0.1:3000/api/entries -H 'content-type: application/json' -d '{"category":"交通","amount":"45.5","currency":"CNY","note":"打车"}'
{"entry":{"category":"交通","amount":45.5,"currency":"CNY","note":"打车"}}

$ curl -s http://127.0.0.1:3000/api/summary
{"byCategory":{"交通":190.54000000000002,"娱乐":191.928,"工资":30000,"餐饮":140.3},"total":30522.768,"byCurrency":{"CNY":{"amount":12156,"baseAmount":12156},"JPY":{"amount":4500,"baseAmount":225},"USD":{"amount":2519.6899999999996,"baseAmount":18141.768}}}

$ curl -s -X POST http://127.0.0.1:3000/api/entries -H 'content-type: application/json' -d '{"category":"交通","amount":"abc","currency":"CNY"}'
{"error":{"message":"parseMoney: invalid numeric format in \"abc\"","code":"bad_request"}}

$ curl -s -X POST http://127.0.0.1:3000/api/entries -H 'content-type: application/json' -d '{"category":"交通","amount":"1","currency":"CNY","x":1}'
{"error":{"message":"POST /api/entries: unknown field(s): \"x\"","code":"bad_request"}}

--- 重启后（Q1=1A 持久化语义验证：内存新增消失，回到 CSV 装载态）---

$ curl -s http://127.0.0.1:3000/api/meta
{"base":"CNY","entryCount":12,"categories":["交通","娱乐","工资","餐饮"],"currencies":["CNY","JPY","USD"]}

$ curl -s http://127.0.0.1:3000/api/summary
{"byCategory":{"交通":145.04000000000002,"娱乐":191.928,"工资":30000,"餐饮":140.3},"total":30477.268,"byCurrency":{"CNY":{"amount":12110.5,"baseAmount":12110.5},"JPY":{"amount":4500,"baseAmount":225},"USD":{"amount":2519.6899999999996,"baseAmount":18141.768}}}

README smoke: ALL OK
