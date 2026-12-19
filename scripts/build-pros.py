#!/usr/bin/env python3
"""Génère backend/services/tycoon-pros-data.js depuis les relevés des trackers (scripts/pros/*.txt).
Fortnite : Fortnite Tracker Power Rankings (top 300 EU, 100 NA, top 10 BR/ASIA/OCE/ME).
Valorant, LoL, CoD, Rocket League : rosters actuels Liquipedia (pays + poste). TFT : liste manuelle.
Note : rang dans le jeu -> 98 (le meilleur) à 58 (le dernier)."""
import re, json, hashlib, sys, os
D = os.path.join(os.path.dirname(__file__), 'pros')
COUNTRY = {'South Korea':'kr','China':'cn','Taiwan':'tw','Hong Kong':'hk','Japan':'jp','United States':'us','Canada':'ca','Mexico':'mx',
 'Brazil':'br','Argentina':'ar','Chile':'cl','France':'fr','Spain':'es','Germany':'de','Poland':'pl','Denmark':'dk','Sweden':'se',
 'Turkey':'tr','Russia':'ru','Ukraine':'ua','United Kingdom':'gb','England':'gb','Scotland':'gb','Wales':'gb','Belgium':'be',
 'Netherlands':'nl','Portugal':'pt','Czechia':'cz','Estonia':'ee','Finland':'fi','Latvia':'lv','Lithuania':'lt','Moldova':'md',
 'Romania':'ro','Serbia':'rs','Kazakhstan':'kz','Indonesia':'id','Malaysia':'my','Philippines':'ph','Singapore':'sg','Thailand':'th',
 'Vietnam':'vn','Australia':'au','New Zealand':'nz','Egypt':'eg','Morocco':'ma','Saudi Arabia':'sa','Tunisia':'tn','Jordan':'jo',
 'Bahrain':'bh','Greece':'gr','Slovenia':'si','Croatia':'hr','Hungary':'hu','Puerto Rico':'pr','Italy':'it','Switzerland':'ch','Austria':'at','Norway':'no'}
ROLES = ['igl','fragger','support','flex']
def h(s): return int(hashlib.md5(s.encode()).hexdigest()[:8], 16)
def clean(n): return n.replace('ǃ','!').replace('\uffa0',' ').strip()
# Stars : force relative (sert à classer les pros sans classement chiffré) ; rôle connu
STAR = {
 'lanes': {'Faker':120,'Chovy':118,'Keria':116,'Ruler':114,'Canyon':114,'Kiin':113,'Zeus':113,'Viper':112,'Knight':112,'Bin':111,'Oner':110,'Gumayusi':110,'Peyz':109,'Caps':109,'Zeka':108,'Bdd':107,'JackeyLove':107,'Elk':107,'Hope':105,'Peanut':105,'Delight':105,'TheShy':104,'Rookie':104,'ShowMaker':104,'Deft':104,'Kanavi':104,'Tarzan':104,'Hans Sama':104,'369':103,'Creme':102,'Scout':102,'Shanks':102,'ON':102,'Lucid':101,'Doran':101,'BrokenBlade':101,'Upset':100,'Caliste':100,'Inspired':100,'Kael':100,'Mikyx':99,'Flandre':99,'Duro':99,'Aiming':99,'Kingen':99,'Pyosik':98,'Canna':98,'Razork':97,'Elyoya':97,'Labrov':96,'Targamas':96,'Vladi':96,'Kellin':96,'CoreJJ':96,'Blaber':96,'Quad':95,'Massu':95,'Bwipo':95},
 'clutch': {'aspas':120,'Demon1':116,'Alfajer':116,'ZmjjKK':116,'TenZ':112,'Chronicle':114,'kaajak':114,'something':114,'f0rsakeN':112,'Jinggg':112,'leaf':112,'trent':112,'mada':111,'BuZz':111,'MaKo':111,'zekken':111,'Boaster':108,'crashies':108,'benjyfishy':108,'Wo0t':108,'nAts':108,'Jemkin':108,'iZu':108,'t3xture':108,'d4v41':107,'whz':107,'Smoggy':106,'Karon':106,'RieNs':106,'stax':106,'johnqt':104,'valyn':104,'Ethan':104,'N4RRATE':104,'Zellsis':103,'Sheydos':104,'Cloud':102,'kamo':103,'Less':104,'Saadhak':103,'artzin':102,'nobody':102,'Knight':102,'Jieni7':101,'Xiesta':104,'Flicker':101,'Meteor':104,'Sayonara':102,'Jamppi':102,'ardiis':102,'Magnum':100,'Neon':101,'keiko':103,'Asuna':102,'bang':100,'skuba':100,'brawk':101,'s0m':100,'invy':101,'PatMen':101,'xffero':100,'monyet':102},
 'frontline': {'Shotzzy':120,'Simp':116,'Dashy':116,'HyDra':115,'aBeZy':113,'Huke':112,'Pred':112,'Mercules':110,'Cellium':110,'Kenny':108,'Snoopy':108,'Drazah':107,'CleanX':106,'Scrap':105,'KiSMET':104,'04':104,'Envoy':104,'Ghosty':104,'Abuzah':104,'Insight':103,'Cammy':103,'MettalZ':103,'Kremp':103,'Skyz':102,'ReeaL':101,'SupeR':101,'RenKoR':101,'Alluka':101,'Scrappy':101,'Kips':101,'Owakening':100,'Lurqxx':100},
 'nitro': {'zen':120,'Vatira':117,'BeastMode':114,'Atomic':112,'Daniel':112,'trk511':112,'M0nkey M00n':110,'Atow':110,'Rw9':110,'Kiileerrz':108,'Firstkiller':108,'ApparentlyJack':107,'dralii':108,'ExoTiiK':104,'Joreuz':104,'yANXNZ':106,'Nwpo':105,'Oski':104,'nass':104,'reveal':104,'juicy':103,'Seikoo':103,'kv1':102,'swiftt':102,'Lostt':101,'DRUFINHO':101,'stizzy':102,'crr':101,'Speed':101,'2Piece':101,'diaz':100,'Superlachie':100,'Amphis':99,'Kronovi':98,'Rizzo':99,'Greatreflex':100,'mtzr':100,'Jordi':100},
}
PIN = {('lanes','Faker'):98,('nitro','zen'):98,('clutch','aspas'):97,('frontline','Shotzzy'):97,('dropzone','Peterbot'):98,('dropzone','Scroll'):97,('dropzone','Sky'):97,('dropzone','Pollo'):96,('board','Dishsoap'):96}
KNOWN_ROLE = {'Boaster':'igl','Ethan':'igl','valyn':'igl','stax':'igl','MaKo':'support','f0rsakeN':'igl','nobody':'igl','johnqt':'igl','Saadhak':'igl','nAts':'support','crashies':'support','Chronicle':'flex','aspas':'fragger','Demon1':'fragger','TenZ':'fragger','Alfajer':'fragger','something':'fragger','Jinggg':'fragger','ZmjjKK':'fragger','zekken':'fragger','leaf':'fragger','trent':'flex','benjyfishy':'flex','Cloud':'igl','Zellsis':'flex','Less':'support','skuba':'support','s0m':'support','RieNs':'support','Wo0t':'fragger',
 'Shotzzy':'fragger','Simp':'fragger','Dashy':'fragger','HyDra':'fragger','aBeZy':'fragger','Huke':'flex','Pred':'fragger','Mercules':'support','Cellium':'igl','Snoopy':'igl','Insight':'igl',
 'zen':'fragger','Vatira':'fragger','BeastMode':'fragger','Atomic':'flex','Daniel':'igl','M0nkey M00n':'igl','Atow':'support','Rw9':'igl','ApparentlyJack':'igl','trk511':'fragger','Kiileerrz':'support','Firstkiller':'fragger','Joreuz':'support','ExoTiiK':'support','dralii':'fragger',
 'Peterbot':'fragger','Pollo':'igl','Queasy':'fragger','Merstach':'igl','Scroll':'fragger','Sky':'igl','Japko':'igl','MrSavage':'fragger','Clix':'fragger','Bugha':'fragger','Acorn':'support','Cooper':'support','Ajerss':'igl'}
POS = {'Top':'flex','Jungle':'igl','Mid':'fragger','Bot':'fragger','Support':'support'}
TFT = [['Dishsoap','us','igl',100],['Huanmie','cn','fragger',99],['Setsuko','us','fragger',98],['Flancy','cn','igl',98],['LituChuan','cn','flex',97],['k3soju','us','igl',97],['Binteum','kr','fragger',97],['XunGe','cn','support',96],['Ningli','cn','fragger',96],['Milala','us','flex',96],['Dr Oh','kr','igl',96],['LiShao','cn','support',95],['Rereplay','us','fragger',95],['Dmen','kr','flex',95],['Jip Pok','kr','support',94],['Vclf','br','igl',93],['GVidigal','br','fragger',93],['DobZ','br','support',92],['Korumau7','jp','flex',92],['Socks','us','fragger',94],['Robinsongz','us','flex',93],['Kurumx','br','igl',93]]
K13 = {'pruzen','firen','zuki','freqs'}   # cartes K13 à part (club K13)
def ovr_of(r, n):  # rang 1..n -> 98..52
  return round(98 - 40 * (((r - 1) / max(1, n - 1)) ** 0.75))
out = []
def finish(game, rows):  # rows: [name, nat, role, score, region]
  rows.sort(key=lambda x: -x[3]); n = len(rows); seen = set()
  for i, (name, nat, role, score, reg) in enumerate(rows):
    k = name.lower()
    if k in seen or k in K13 or not nat: continue
    seen.add(k)
    ovr = min(98, PIN.get((game, name), ovr_of(i + 1, n)))
    out.append([name, game, nat, role, ovr, i + 1, reg])
# Fortnite
fn = open(os.path.join(D, 'fn.txt')).read()
REG = {'E':'EU','C':'NAC','W':'NAW','B':'BR','A':'ASIA','O':'OCE','M':'ME'}
rows = {}
for m in re.finditer(r'([ECWBAOM])(\d+):(.*?):([a-z]*):(\d+)(?= [ECWBAOM]\d+:|\s*$)', fn.replace('\n', ' ')):
  reg, rk, name, nat, pts = m.group(1), int(m.group(2)), clean(m.group(3)), m.group(4), int(m.group(5))
  if not re.fullmatch(r"[\w .!'\-]{2,16}", name) or re.search(r'[^\x00-\x7f]', name): continue   # pseudos illisibles en jeu
  nat = nat or {'C':'us','W':'us','B':'br','A':'jp','O':'au','M':'sa'}.get(reg, '')
  if name.lower() in rows and rows[name.lower()][3] >= pts: continue
  rows[name.lower()] = [name, nat, KNOWN_ROLE.get(name, ROLES[h(name) % 3]), pts, REG[reg]]
finish('dropzone', list(rows.values()))
def team_file(fname, game, deflt):
  rows = []
  for part in open(os.path.join(D, fname)).read().replace('\n', '').split('|'):
    if not part.strip(): continue
    bits = part.split('~'); name = clean(bits[0]); ctry = bits[1]; extra = bits[2] if len(bits) > 2 else ''
    nat = COUNTRY.get(ctry)
    if not nat: print('pays inconnu', ctry, name, file=sys.stderr); continue
    role = KNOWN_ROLE.get(name) or POS.get(extra) or ROLES[h(game + name) % 4]
    score = STAR.get(game, {}).get(name) or deflt(name, nat, extra) + (h(name) % 7) - 3
    rows.append([name, nat, role, score, extra if game == 'clutch' else ''])
  finish(game, rows)
TOP_VAL = {'G2','Fnatic','Sentinels','NRG','Paper Rex','T1','Gen.G','EDward','Bilibili','Team Heretics','Team Liquid','MIBR','Team Vitality','DRX','XLG','LOUD','Karmine Corp','Rex Regum Qeon','Gentle Mates'}
team_file('val.txt', 'clutch', lambda n, c, t: 90 if t in TOP_VAL else 82)
team_file('lol.txt', 'lanes', lambda n, c, t: 90 if c in ('kr', 'cn') else 86 if c in ('fr','es','de','pl','dk','se','tr','be','gr','si','cz','hr','lt') else 80)
team_file('cod.txt', 'frontline', lambda n, c, t: 92)
team_file('rl.txt', 'nitro', lambda n, c, t: 92)
finish('board', [[a, b, c, d, ''] for a, b, c, d in TFT])
by = {}
for r in out: by.setdefault(r[1], []).append(r)
print({g: len(v) for g, v in by.items()}, file=sys.stderr)
print('pays :', sorted({r[2] for r in out}), file=sys.stderr)
js = ["'use strict';", '// Généré par scripts/build-pros.py — ne pas modifier à la main (l\'admin modifie pays / rôle / note dans le jeu).',
      '// [pseudo, jeu, pays, rôle, note, rang dans le jeu, région]', 'module.exports = [']
for g in ['dropzone','nitro','board','clutch','lanes','frontline']:
  for r in sorted(by.get(g, []), key=lambda x: x[5]): js.append('  ' + json.dumps(r, ensure_ascii=False) + ',')
js.append('];')
open(os.path.join(os.path.dirname(__file__), '..', 'backend', 'services', 'tycoon-pros-data.js'), 'w').write('\n'.join(js) + '\n')
