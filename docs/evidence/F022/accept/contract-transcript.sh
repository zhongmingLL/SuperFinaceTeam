#!/usr/bin/env bash
# F022 acceptance contract transcript — acceptor-agent, isolated instance 127.0.0.1:3121
# revision under test: origin/main @ 4cb67abb71f51d83c2f9bcceeb35abff6215ea43
# All requests bypass proxy (--noproxy '*') to hit the local instance directly.
set -u
B=http://127.0.0.1:3121
c() { curl -s --noproxy '*' "$@"; }
expect_json() { c "$B/api/entries?index=1" | python3 -c "
import json,sys
e=[x for x in json.load(sys.stdin)['entries'] if x['index']==0][0]
import json as j
print(j.dumps({'category':e['category'],'amount':e['amount'],'currency':e['currency'],'note':e.get('note','')}))
"; }
show0() { c "$B/api/entries?index=1" | python3 -c "
import json,sys
e=[x for x in json.load(sys.stdin)['entries'] if x['index']==0][0]
print('entry0:', json.dumps(e, ensure_ascii=False))
"; }
hdr() { echo; echo "### $1"; }

echo "== F022 acceptance contract transcript =="
echo "instance: $B  (isolated acceptance, port 3121; runtime 3005/3014 and alpha 3007/3016 untouched)"

hdr "AC-3: default GET vs ?index= opt-in"
echo "-- default GET (first 200B):"
c "$B/api/entries" | head -c 200; echo
echo "-- ?index=1 (first 260B, index is first key):"
c "$B/api/entries?index=1" | head -c 260; echo
echo "-- ?index= (empty value) byte-identical to default:"
c "$B/api/entries" > /tmp/a-cc-default.json
c "$B/api/entries?index=" > /tmp/a-cc-empty.json
if cmp -s /tmp/a-cc-default.json /tmp/a-cc-empty.json; then echo "IDENTICAL"; else echo "DIFF!"; fi

hdr "AC-1: PATCH partial update (amount only) on index 0"
c -X PATCH -H 'content-type: application/json' -d "{\"amount\":\"50\",\"expect\":$(expect_json)}" "$B/api/entries/0"; echo
show0

hdr "AC-1: note set then empty-string clears (note key absent after clear)"
c -X PATCH -H 'content-type: application/json' -d "{\"note\":\"验收备注\",\"expect\":$(expect_json)}" "$B/api/entries/0"; echo
c "$B/api/entries?index=1" | python3 -c "
import json,sys
e=[x for x in json.load(sys.stdin)['entries'] if x['index']==0][0]
print('after set, note =', repr(e.get('note')))
"
c -X PATCH -H 'content-type: application/json' -d "{\"note\":\"\",\"expect\":$(expect_json)}" "$B/api/entries/0"; echo
c "$B/api/entries?index=1" | python3 -c "
import json,sys
e=[x for x in json.load(sys.stdin)['entries'] if x['index']==0][0]
print('note key present after clear:', 'note' in e)
"

hdr "AC-1: parseMoney verbatim error (amount 'abc')"
c -X PATCH -H 'content-type: application/json' -d '{"amount":"abc"}' -o /dev/null -w 'http=%{http_code} ' "$B/api/entries/0"; echo
c -X PATCH -H 'content-type: application/json' -d '{"amount":"abc"}' "$B/api/entries/0"; echo

hdr "AC-1: unknown field reject (foo)"
c -X PATCH -H 'content-type: application/json' -d '{"foo":1}' -o /dev/null -w 'http=%{http_code} ' "$B/api/entries/0"; echo
c -X PATCH -H 'content-type: application/json' -d '{"foo":1}' "$B/api/entries/0"; echo

hdr "AC-4: expect mismatch -> 409 verbatim + zero state change"
c -X PATCH -H 'content-type: application/json' -d '{"amount":"99","expect":{"category":"餐饮","amount":1,"currency":"CNY","note":""}}' -o /dev/null -w 'http=%{http_code} ' "$B/api/entries/0"; echo
c -X PATCH -H 'content-type: application/json' -d '{"amount":"99","expect":{"category":"餐饮","amount":1,"currency":"CNY","note":""}}' "$B/api/entries/0"; echo
show0

hdr "AC-5: method matrix / deep 404 / 404 out-of-range / 413"
echo -n "GET /api/entries/0 -> "; c -o /dev/null -w '%{http_code} ' "$B/api/entries/0"; c -i "$B/api/entries/0" | grep -i '^allow' | tr -d '\r'; echo
echo -n "POST /api/entries/0 -> "; c -o /dev/null -w '%{http_code}\n' -X POST -H 'content-type: application/json' -d '{}' "$B/api/entries/0"
echo -n "GET /api/entries/0/deep -> "; c -o /dev/null -w '%{http_code}\n' "$B/api/entries/0/deep"
echo -n "PATCH /api/entries/999 -> "; c -o /dev/null -w '%{http_code} ' -X PATCH -H 'content-type: application/json' -d '{"amount":"1"}' "$B/api/entries/999"; c -X PATCH -H 'content-type: application/json' -d '{"amount":"1"}' "$B/api/entries/999"; echo
echo -n "PATCH 70000B body -> "
python3 - <<'EOF'
import json, urllib.request
req = urllib.request.Request('http://127.0.0.1:3121/api/entries/0', data=json.dumps({'note':'x'*70000}).encode(), method='PATCH', headers={'content-type':'application/json'})
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
try:
    opener.open(req); print('UNEXPECTED 2xx')
except urllib.error.HTTPError as e:
    print('http=%d' % e.code, e.read().decode()[:130])
EOF
echo -n "DELETE 70000B body -> "
python3 - <<'EOF'
import json, urllib.request
req = urllib.request.Request('http://127.0.0.1:3121/api/entries/1', data=json.dumps({'note':'x'*70000}).encode(), method='DELETE', headers={'content-type':'application/json'})
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
try:
    opener.open(req); print('UNEXPECTED 2xx')
except urllib.error.HTTPError as e:
    print('http=%d' % e.code)
EOF

hdr "AC-2: DELETE body-optional + splice"
MAX=$(c "$B/api/entries?index=1" | python3 -c "import json,sys; d=json.load(sys.stdin)['entries']; print(max(x['index'] for x in d))")
echo "max canonical index before: $MAX"
echo -n "1st DELETE /api/entries/$MAX (no body) -> "; c -o /dev/null -w 'http=%{http_code}\n' -X DELETE "$B/api/entries/$MAX"
echo -n "2nd DELETE (same id) -> "; c -X DELETE "$B/api/entries/$MAX"; echo
MAX2=$(c "$B/api/entries?index=1" | python3 -c "import json,sys; d=json.load(sys.stdin)['entries']; print(max(x['index'] for x in d))")
echo "max canonical index after: $MAX2 (splice: -1)"
c "$B/api/meta"; echo
