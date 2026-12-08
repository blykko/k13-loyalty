# Guide de style des posts K13 (Studio de publication)

Tiré de la lecture des posts publics du compte X **@K13esport** (≈ 640 posts, 2024 → déc. 2026).
Sert de référence pour enrichir la banque de textes `backend/services/studio/captions/`.
L'archive brute des tweets n'est **pas** dans le repo.

## Ton

- Français, direct, enthousiaste, proche de la commu. Tutoiement collectif (« vous »), « on » pour l'équipe.
- **MAJUSCULES** pour la hype (top 1, qualif, cash), phrase normale pour l'info.
- Phrases courtes, souvent 1 à 3 lignes. La première ligne porte tout le message.
- Défaites assumées avec humour ou sobriété (« fortnite nous nerf… », « Malheureusement on ne passe à rien du cash… »).
- Suspense avec les points de suspension (« Il arrive… », « 2/3... »).
- Lettres répétées pour l'émotion (« NICEEEEEEEE », « ZUKIII »), à doser.

## Structure récurrente

**Annonce de cup (gameday)**

```
Nouvelle SQUAD Victory Cup !

⏰ • 19h00
📺 • https://Twitch.tv/k13esport
🎙️ • @SfamNinja

#K13WIN 🩵
```

**Résultat / live**

```
Incroyable Top #2 pour @VZuki_1
Une dernière game pour aller chercher la qual !
```

**Classement**

```
Malheureusement on ne passe à rien du cash…
@Firenfn1 : #74
@VZuki_1 : #80
#K13WIN
```

## Règles d'écriture

- Places : « Top #3 », « Top 1 », classement « #12 : @pseudo ».
- Gains : « +50$ », « (+100$*) », progression « 1/3... 2/3... ».
- Hashtag de fin : `#K13WIN`, suivi de 🩵. Partenariat ATK : `#K13xATK`.
- Emojis : 🩵 📺 🎙️ ⏰ 🫡 🏆 👊 🔥 ⌛️, en petite quantité.
- Noms de cups tels qu'écrits par K13 : Eval Cup, Cash Cup, Victory Cup, FNCS (Solo Reload, Heats, Grand, Globals), Zero Build, LAN, EWC, Brawl Stars.
- Mentionner les joueurs par leur @ quand on l'a, sinon par leur pseudo.

## Exemples réels (extraits)

| Situation | Post |
| --- | --- |
| Top 1 en live | « ON ENCHAÎNE ON ENCHAÎNE !! / Nouveau Top #1 et c'est pour Zuki ! » |
| Top 1 en live | « INCROYABLE TOP #1 DE PRUZEN ! / Parfait pour remonter dans la qual » |
| Top 1 serré | « C'ÉTAIT TELLEMENT CLOSE ! » |
| Gameday | « Dernière minute, c'est l'EVAL Cup ce soir ! » |
| Gameday | « Quoi de mieux qu'une TRIO CASH CUP pour bien finir la semaine ? » |
| Gameday | « QUI DIT JEUDI, DIT EVAL PERF ! / RDV 18H CE SOIR. » |
| Gameday FNCS | « Dernière chance pour se qualifier au FNCS Solo RELOAD ! » |
| Objectif | « On n'était pas loin du cash la session précédente. Le Top #20 ou rien ! » |
| Qualif | « Magnifique 3/3 pour nos joueurs, on sera donc en cast pour la finale ! » |
| Qualif | « Top 1 sur la dernière game qui nous qualifie en finale ! » |
| Cash | « NICEEEEEEEE +50$ / 1/3... » puis « ET DE DEUX ! (+100$*) / 2/3... » |
| Résultat | « Top 1 sur la dernière game ! / On finit sur un magnifique Top #7 de la Cup » |
| Raté | « Malheureusement on ne passe à rien du cash… » |
| Raté (humour) | « Tout le monde est qualifié au FNCS, sauf nous… » |
| Finale | « Ce soir, ça sera la FINALE ! / On va montrer à la FRANCE qui nous sommes… » |

## Banque de textes

- Un fichier par famille de situations (`gameday.js`, `live.js`, `results.js`, `extra.js`).
- Une ligne = un texte : `étiquettes | texte`. `*` = générique ; sinon cups/formats (`fncs,cash,trio`).
  `¶` = retour à la ligne.
- Variables : `{cup} {joueur} {joueurs} {top} {heure} {gain} {qual} {game} {next} {classement}`.
  Un texte n'est proposé que si toutes ses variables sont connues.
- Le pied (heure, Twitch, cast, hashtag) est ajouté automatiquement : ne pas l'écrire dans les textes.
