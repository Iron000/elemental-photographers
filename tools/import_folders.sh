#!/bin/bash
# usage: run.sh start count
K=$(cat /tmp/ph/key)
python3 -I -c "
import json,sys;f=json.load(open('/tmp/ph/folders.json'))[$1:$1+$2];print(json.dumps({'pin':'YOUR_PIN','size':400,'per':4,'folders':[x['f'] for x in f]}))" > /tmp/ph/body.json
curl -s -m 150 -X POST https://aykyqjimcdjanvtlanxr.supabase.co/functions/v1/import-drive -H "Authorization: Bearer $K" -H "apikey: $K" -H 'Content-Type: application/json' -d @/tmp/ph/body.json
