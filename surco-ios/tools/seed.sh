#!/bin/bash
# Crea canciones de prueba (voz sintetizada) y un historial de escuchas en el simulador.
set -e
D="$1"   # carpeta de datos de la app
mkdir -p "$D/Documents/Listas" "$D/Documents/Musica" "$D/Library/Application Support/surco"
mk() { # lista, nombre
  local dir="$D/Documents/Listas/$1"; mkdir -p "$dir"
  say -o /tmp/s.aiff "$2" && afconvert -f m4af -d aac /tmp/s.aiff "$dir/$2.m4a"
}
for s in "Queen - Bohemian Rhapsody" "Queen - Don't Stop Me Now" "Eminem - Lose Yourself" "Eminem - Till I Collapse" "Linkin Park - Numb" "Imagine Dragons - Believer" "Kanye West - Stronger"; do mk "Gym" "$s"; done
for s in "Tame Impala - Let It Happen" "Arctic Monkeys - 505" "Arctic Monkeys - Do I Wanna Know" "Cigarettes After Sex - Apocalypse" "The Smiths - There Is a Light" "Mac DeMarco - Chamber of Reflection"; do mk "Chill noche" "$s"; done
for s in "Bad Bunny - Tití Me Preguntó" "Bad Bunny - Me Porto Bonito" "Quevedo - Columbia" "Rosalía - Despechá" "Bad Bunny - Ojitos Lindos" "Feid - Normal"; do mk "Fiesta" "$s"; done
for s in "Daft Punk - Get Lucky" "Daft Punk - Instant Crush" "Daft Punk - Lose Yourself to Dance" "Daft Punk - Giorgio by Moroder"; do mk "Random Access Memories" "$s"; done
python3 - "$D" <<'PY'
import json,sys,time,random,os
D=sys.argv[1]
docs=os.path.join(D,'Documents')
t={}
now=time.time()*1000
for root,_,files in os.walk(os.path.join(docs,'Listas')):
    for f in files:
        rel=os.path.relpath(os.path.join(root,f),docs)
        p=random.randint(0,25); h=[0]*24
        for _ in range(p): h[random.choice([8,9,18,19,20,21,22,23])]+=1
        t[rel]=[p, now-random.randint(0,40)*86400000, random.randint(0,4), now-60*86400000, h, p*200000]
d={}
for i in range(20):
    k=time.strftime('%Y%m%d', time.localtime(now/1000-i*86400))
    d[k]=[random.randint(0,30), random.randint(0,7200000)]
json.dump({"t":t,"x":{},"d":d,"v":2},open(os.path.join(D,'Library/Application Support/surco/surco_escuchas.json'),'w'))
json.dump({"albums":["Random Access Memories"],"refs":{},"order":{},"created":{},"folders":{},"folderOrder":[],"meta":{}},open(os.path.join(D,'Library/Application Support/surco/biblioteca.json'),'w'))
PY
