# K13 Loyalty

Programme de fidélité de K13 Esport : site (Node.js / Express, base sql.js), bot Discord (discord.js),
connexions Discord / Twitch, StreamElements, et paiement de la boutique par Stripe.

Déploiement : chaque push sur `main` déclenche `.github/workflows/deploy.yml`, qui met à jour le code
sur le VPS (`git pull`) puis reconstruit le conteneur Docker.

## Démarrer en local

```bash
npm ci
cp .env.example .env   # puis remplir les valeurs
npm run dev            # http://localhost:3000 (admin : /admin)
npm test               # tests (node:test, sans réseau)
```

**Aucun secret dans le repo.** Clés, tokens et fichiers de compte de service vont uniquement dans le `.env`
et le dossier `data/` du VPS (ignorés par git). Vérifier `git diff` avant chaque commit.

## Organisation

| Dossier | Contenu |
| --- | --- |
| `backend/routes/` | routes Express : `auth`, `user`, `admin`, `shop` (paiement boutique + webhook Stripe) |
| `backend/services/` | logique métier : défis, fidélité, bot Discord, notifications… |
| `backend/services/shop/` | boutique Odoo → Stripe Checkout : catalogue, livraison, client Stripe, signature des webhooks |
| `backend/services/jerseys/` | module « Commandes maillots » (voir ci-dessous) |
| `backend/services/studio/` | module « Studio de publication » (voir ci-dessous) |
| `backend/services/planning/` | module « Planning hebdo des compétitions et des casts » (voir ci-dessous) |
| `backend/services/community/` | module « Communauté » : ex-accueil_bot fusionné (voir ci-dessous) |
| `backend/services/brand.js` | charte K13 2027 (couleurs, polices) commune aux visuels générés |
| `backend/services/google/` | authentification par compte de service et client Google Sheets |
| `frontend/public/` | site membre et page admin |
| `test/` | tests automatiques (mocks Stripe, Google, Discord ; base en mémoire) |

## Module « Commandes maillots »

La page `/boutique` du site Odoo envoie le panier à `POST /api/shop/checkout`, qui recalcule les prix
depuis le catalogue et crée une session Stripe Checkout. Pour un panier avec maillot, Stripe demande
aussi le téléphone et le pseudo Discord (optionnel). Taille et flocage sont rangés dans les métadonnées
de chaque article.

Une fois le paiement fait, Stripe appelle `POST /api/shop/webhook` (signature vérifiée) :

1. la commande est enregistrée dans `jersey_orders` (une seule fois par session Stripe) ;
2. l'acheteur est retrouvé par son pseudo ou ID Discord, sinon par l'e-mail Discord vérifié de son compte ;
3. il reçoit **+20 000 points** (une fois par commande) et le rôle **K13 Ultra** ;
4. une ligne par maillot est ajoutée dans l'onglet « Commandes » du Google Sheet privé ;
   l'onglet « Stats » (ventes par jour, par taille, par pays, CA cumulé, 4 graphiques) se met à jour seul ;
5. un message court part dans le salon staff, sans nom, adresse, e-mail ni téléphone.

Sans correspondance, la commande apparaît dans l'admin, onglet **Maillots**, avec le badge « À rattacher » :
bouton **Rattacher** (pseudo du site, pseudo Discord ou ID Discord). Elle est aussi rattachée automatiquement
quand le membre se connecte avec le même e-mail Discord. Un remboursement Stripe passe la commande en
« Remboursée » (Sheet et admin) et prévient le staff ; les points ne sont pas retirés automatiquement.

Chaque étape est marquée en base : un événement rejoué par Stripe ne crédite jamais deux fois.
Une étape en échec (Google, Discord) est relancée par Stripe, au redémarrage du serveur, ou par le
bouton 🔄 de l'admin.

**Données personnelles** : nom, adresse et téléphone ne sont écrits que dans le Google Sheet privé.
Ni la base, ni les logs, ni Discord ne les contiennent.

### Mise en place

1. **Google** (gratuit) : créer un projet sur console.cloud.google.com, activer *Google Sheets API*,
   créer un compte de service et une clé JSON. Copier la clé sur le VPS dans
   `data/google-service-account.json` (`chmod 600`). Créer le Google Sheet et le partager en **Éditeur** avec
   l'e-mail du compte de service. Les onglets « Commandes » et « Stats » sont créés automatiquement.
2. **Stripe** : Développeurs → Webhooks → endpoint `https://loyalty.k13-esport.com/api/shop/webhook`,
   événements `checkout.session.completed`, `checkout.session.async_payment_succeeded` et `charge.refunded`.
3. **`.env` du VPS** : `STRIPE_WEBHOOK_SECRET`, `GOOGLE_SERVICE_ACCOUNT_FILE`, `JERSEY_SHEET_ID`
   (et au besoin `JERSEY_REWARD_POINTS`, `JERSEY_ROLE_ID`, `JERSEY_STAFF_CHANNEL_ID`), puis redémarrer le conteneur.
4. Le rôle du bot doit être **au-dessus** du rôle K13 Ultra dans la liste des rôles du serveur.

Sans `STRIPE_WEBHOOK_SECRET`, le module est désactivé (une ligne dans les logs au démarrage).

## Module « Studio de publication »

Prépare les posts réseaux de K13 (gameday, live, résultats, qualifs, cash, finale…) **sans aucun frais** :
pas d'IA payante, pas d'API X payante.

1. Un CM crée le post depuis Discord (`/studio type:… cup:… joueurs:…`) ou l'admin, onglet **Studio**
   (aperçu de l'affiche en direct, image de fond facultative).
2. Le serveur dessine l'**affiche** (PNG 1080×1350 aux couleurs K13) et tire **3 textes** dans une banque
   de plus de 800 modèles écrits dans le ton du compte X K13 (voir `docs/studio-style-guide.md`).
   Les modèles propres à la cup (FNCS, Cash Cup, Eval Cup, Brawl Stars…) et au format sont favorisés,
   et ceux dont une info manque (heure, gain, classement…) sont écartés.
   **Résultats** : le ton est deviné d'après la meilleure place (exceptionnel : top 25 en cash cup ou top 3
   en finale / Division ; positif ; neutre ; négatif) et se change d'un clic (menu « Ton » sur Discord,
   champ « Ton » dans l'admin). Les tops ne sont jamais dans le texte, seulement sur l'affiche.
3. Le message de validation part dans le salon staff : **Valider**, **Modifier** (texte),
   **Autres textes**, choix de la variante, retouches **Plus court / Plus hype / Plus sobre**, **Refuser**.
   Seuls les rôles marketing (`STUDIO_ROLE_IDS`) ou « Gérer le serveur » peuvent cliquer.
4. **« Valider » ne poste rien** : c'est le feu vert de la com. Une fois validé :
   - **X** : le bouton « Poster sur X » ouvre x.com avec le texte déjà rempli, sur le compte connecté ;
     il reste à joindre l'affiche (bouton ⬇️ dans l'admin ou image du message Discord) ;
   - **Instagram** : à poster à la main (le bot ne poste jamais lui-même).

Les résultats sont saisis à la main (« Nom @pseudo #place », un joueur par ligne) : aucune source
gratuite et fiable des classements Fortnite n'est disponible sans clé.

### Mise en place

1. **`.env` du VPS** : `STUDIO_CHANNEL_ID` (salon de validation), et au besoin `STUDIO_ROLE_IDS`,
   puis redémarrer. La commande `/studio` est enregistrée au démarrage du bot.
2. **Instagram (non utilisé pour l'instant : le bot ne poste jamais lui-même)** : le compte Instagram doit être *professionnel* et relié à une page
   Facebook. Sur developers.facebook.com, créer une app, ajouter *Instagram Graph API*, générer un jeton
   longue durée avec `instagram_basic` et `instagram_content_publish`, puis remplir `INSTAGRAM_USER_ID`
   et `INSTAGRAM_ACCESS_TOKEN`. Le jeton expire après 60 jours : en cas d'échec, le post reste « à valider »
   avec l'erreur affichée.

Sans `STUDIO_CHANNEL_ID`, le module est désactivé (une ligne dans les logs au démarrage).

### Pilote automatique : gameday et résultats (toujours validés à la main)

Le pilote prépare tout, mais **rien n'est publié sans un clic sur « Valider »** (les résultats peuvent être faux).
Pour chaque cup du planning (module Planning) :

- **3 h avant** : l'affiche et le texte du gameday arrivent dans le salon du Studio avec un ping de l'équipe com
  (`STUDIO_PING_ROLE_ID`). Boutons **Valider**, **Modifier le texte**, **Autre texte**, retouches, **Annuler**.
  « Valider » ne poste rien : **1 h avant la cup**, le bot pingue la com avec « Poster sur X » (texte prérempli,
  il reste à joindre l'affiche). Validé après cette heure : le rappel part tout de suite.
  Sans validation, rien ne se passe. Les posts créés à la main (admin, /lancer) ne pinguent personne ;
  pour que le ping fonctionne, le rôle doit être mentionnable ou le bot doit avoir « Mentionner tous les rôles ».
- Le texte s'adapte à la cup (Eval, Cash Cup, FNCS, Reload, Victory…) et au format (solo, duo, trio, squad).
- **Pied du tweet** : s'il y a un caster (« Je caste » dans le planning), le lien Twitch puis son pseudo X
  (ex. `@SfamNinja`, d'après la liste des casters) ; sinon pas de lien, juste « Pas de cast ».
- **Fin de la cup** : bouton « Entrer les tops » (une seule case : `Firen : 74`, un joueur par ligne).
  L'affiche des résultats est proposée ; **les tops sont seulement sur l'affiche**, jamais dans le texte.
  « Valider » donne le lien « Poster sur X ». Le ton du texte suit les places (menu « Ton » pour le changer).
- Le bot ne poste jamais sur X ni Instagram : X n'a pas d'API gratuite, le bouton ouvre x.com avec le texte.

**Affiches** (admin, onglet Studio → « Affiches par cup ») : on envoie les exports Photoshop (PNG 1200×1500),
plusieurs d'un coup. **Le nom du fichier suffit** : « Eval Cup gameday.png », « Trio Cup resultats.png »
(« Eval » va à toutes les cups qui contiennent Eval ; « Reload Cash Cup » passe avant « Cash Cup ») ;
« gameday.png » ou « resultats.png » seuls = affiche par défaut. Même nom : l'affiche est remplacée.
- **Gameday d'une cup** : utilisé tel quel. Gameday par défaut : le nom de la cup est écrit en bas à gauche.
- **Résultats** : exporter **sans les calques date et tops** ; « QUALIFIED RESULTS », la date (`10 // 27 // 2026`)
  et les étiquettes `#74 K13 FIREN` sont posés aux mêmes endroits que sur le modèle K13.
Sans aucune affiche : affiche K13 de dépannage dessinée (mêmes repères, sans visuel de skin).

**Casters** (même onglet) : seulement si le nom Discord n'est pas le pseudo X (Sfam → SfamNinja).

`/lancer module:Gameday et résultats` : aperçu privé des deux affiches et textes pour la prochaine cup,
ou passage immédiat du pilote (propositions, rien n'est publié sans validation). `STUDIO_AUTO=off` coupe le pilote.

## Module « Planning hebdo des compétitions et des casts »

Gratuit. Les compétitions viennent du **calendrier iCal** de Fortnite Tracker : sur le calendrier (région EU),
**Download iCal**, puis on importe le fichier .ics dans l'admin (onglet **Planning**) ou avec
`/planning import fichier:` (semaine en cours et 8 suivantes, heures converties en heure de Paris, régions hors
Europe écartées). Avec `PLANNING_ICS_URL`, le serveur tente aussi l'import tout seul chaque lundi ; Fortnite
Tracker protège ce lien (Cloudflare), donc s'il refuse, on garde l'import du fichier. Le copier-coller de la
page Events reste accepté. Les noms, jours et horaires sont reconnus en anglais comme en
français, les autres régions et les doublons sont ignorés. À chaque nouvelle saison, un import suffit.

**Tri à l'import** : seules les cups qu'on caste restent, celles avec du cash à la clé (Cash Cup, FNCS,
Eval / Performance Evaluation, Victory Cup, Globals, LAN…). Les Ranked Cups, Skin Cups et cups mobile, console ou
test sont ignorées. Les rounds d'une même cup le même jour sont rassemblés (Round 1 18h-20h + Round 2 21h-23h
→ 18h-23h) et les noms simplifiés (plus de crochets, « Round 2 », « Event 1 », « EU »). Dans Discord, les
compétitions se choisissent par leur nom (`/planning modifier competition:` avec autocomplétion).

**Images des cartes** : l'image officielle de chaque cup est prise sur le **site de Fortnite** (contenu public
d'Epic, gratuit, sans clé : titre du tournoi le plus proche, saison la plus récente, jamais la version mobile).
Elle est ajoutée à l'import et toutes les 6 h aux cartes qui n'en ont pas. Une image choisie à la main ou
la banque d'images (choisie par le nom de la cup) reste prioritaire ; sans image Fortnite, la banque sert.

- **Chaque lundi matin** (`PLANNING_POST_HOUR`, 9 h par défaut), le bot poste la semaine dans le salon des
  casters : le **visuel du planning en grand**, puis une ligne par compétition avec les menus **✅ Je caste…**
  et **❌ Pas dispo…**, **Visuel → Studio** et **Actualiser**. Le message (visuel compris) se met à jour à chaque
  réponse ou modification.
- **Rappel aux casters** : chaque caster qui a mis **✅ Je caste** est pingué dans le salon des casters
  **5 h avant la cup** (`PLANNING_REMIND_HOURS`, 0 = aucun rappel), une seule fois par cup. Pas de rappel si
  la cup n'a pas d'heure, si le jour est DAY OFF ou si le caster s'est inscrit après l'heure du rappel.
- **Ajustements (staff)** : `/planning ajouter | modifier | retirer | dayoff | publier | visuel | voir`, ou l'admin.
  Les **events perso** ont leur propre texte, horaire et image.
- **Visuel « PLANNING DES COMPÉTITIONS »** (1600×900, charte 2027) : une colonne par jour, une carte par
  compétition (deux cartes empilées si besoin), « DAY OFF » sinon. Les images des cartes viennent de la
  **banque d'images** gérée dans l'admin (ou de l'image propre à l'event).
- **Post X du planning** : « Visuel → Studio » crée un post dans le salon com (visuel + phrase courte : ni la
  liste des cups, déjà sur le visuel, ni lien Twitch), validé comme les autres puis posté à la main sur X.

### Mise en place

1. Inviter le bot sur le serveur des casters (Discord Developer Portal → OAuth2 → URL Generator :
   `bot` + `applications.commands`) et lui donner l'accès au salon.
2. **`.env` du VPS** : `PLANNING_CHANNEL_ID`, `PLANNING_GUILD_ID` (si autre serveur), `PLANNING_CASTER_ROLE_IDS`
   et au besoin `PLANNING_STAFF_ROLE_IDS`, puis redémarrer.

Sans `PLANNING_CHANNEL_ID`, le module est désactivé (une ligne dans les logs au démarrage).

## Tester ou lancer un module tout de suite : `/lancer`

Commande réservée aux admins : `/lancer module:<Tout | Planning | Gameday et résultats | Rapports sponsors | Contrats | Compta | Idées> mode:<…>`.

- **Aperçu privé** (défaut) : planning (message + visuel), rapport sponsor du mois en cours (PDF + HTML),
  rappels de contrat sur un contrat fictif, récap compta avec graphiques, digest d'idées. Tout arrive dans des
  réponses visibles par toi seul ; rien n'est envoyé dans les salons.
- **Envoyer pour de vrai** : publie maintenant, pour la semaine ou le mois en cours, dans les salons configurés
  (planning des casters, rapports dans le salon staff, rappels dus, synchro Stripe + récap, digest comm).

Un module désactivé est signalé avec la variable du `.env` qui manque.

## Module « Rapports sponsors »

Gratuit. Le bot relève chaque jour les statistiques de K13 et, **le 1er du mois** (`SPONSOR_REPORT_HOUR`, 9 h
par défaut), génère un rapport par sponsor actif (HTML autonome + PDF A4, charte 2027) qu'il dépose dans le
**salon staff** pour relecture. **Rien n'est envoyé automatiquement au sponsor.**

- **Sources** : Twitch (followers, heures regardées, pic et durée de live, relevés toutes les 10 min),
  YouTube (abonnés, vues, clé API gratuite), Instagram (abonnés, jeton du Studio), Discord (membres ; messages
  et vocal des membres liés), inscrits K13 Loyalty, ventes boutique. X et TikTok n'ont pas d'API gratuite :
  saisie manuelle dans l'admin. Une saisie manuelle n'est jamais écrasée par le relevé automatique.
- **Rapport** : tuiles avec progression, courbe de croissance par plateforme, barres mois par mois (12 mois),
  activité jour par jour, camemberts (audience par plateforme, temps passé), résultats sportifs du mois (posts
  du Studio publiés), utilisations du code promo du sponsor (saisies à la main), logos du sponsor et de K13.
- **Admin, onglet Sponsors** : sponsors (logo, code promo, notes), utilisations mensuelles du code, saisies
  manuelles, derniers chiffres, génération à la demande et téléchargement des rapports. Les fichiers restent
  privés (`data/sponsors`, servis seulement à l'admin connecté).

### Mise en place

1. **`.env` du VPS** : `SPONSOR_REPORT_CHANNEL_ID` (salon staff), et en option `YOUTUBE_API_KEY` +
   `YOUTUBE_CHANNEL_ID` (Google Cloud → YouTube Data API v3 → Identifiants → Clé API), puis redémarrer.
2. Ajouter les sponsors dans l'admin. Sans sponsor, un rapport K13 général est produit.

Les courbes se remplissent au fil des jours : la collecte commence au déploiement.

## Module « Rappels de fin de contrat » (confidentiel)

Gratuit. Le bot **lit** le salon privé où le staff dépose les contrats (message + PDF) et n'en garde que
**le nom, la date de début, la date de fin et le lien du message**. Ni rémunération, ni clauses, ni texte :
le PDF est lu en mémoire puis oublié, rien de son contenu n'est écrit dans les logs, et le document reste
uniquement dans le salon privé. Le bot n'écrit jamais dans ce salon (un avertissement s'affiche au démarrage
s'il en a le droit).

- **Dates** : retenues seulement si elles suivent une formule claire (« du … au … », « prendra fin le … »,
  « date de fin : … »). Sinon le bot demande au staff dans le salon des rappels : `/contrat date`.
- **Rappels** à J-60, J-30, J-7 et J-0 dans le salon staff privé et en MP aux rôles admin : nom, date de fin
  et lien du message, rien d'autre. Au déploiement, seul le rappel le plus urgent part.
- **Commandes** (staff, réponses visibles par l'auteur seul) : `/contrats` (liste, `archives` en option),
  `/contrat ajouter | date | archiver`.

### Mise en place

1. Dans le salon des contrats, donner au bot **Voir le salon** et **Lire l'historique**, et lui **retirer**
   **Envoyer des messages**.
2. **`.env` du VPS** : `CONTRACTS_CHANNEL_ID`, et au besoin `CONTRACTS_ALERT_CHANNEL_ID` et `CONTRACTS_ROLE_IDS`,
   puis redémarrer. Le bot lit l'historique du salon au démarrage.

## Module « Comptabilité »

Gratuit. Un registre local (source de vérité) recopié dans le Google Sheet **« Compta K13 »** :
onglets **Recettes**, **Dépenses**, **Virements**, **Synthèse mensuelle**, **Bilan annuel** (AG / FDVA) et
**Graphiques** (recettes / dépenses par mois, solde cumulé, dépenses par catégorie).

- **Stripe** (toutes les heures) : chaque paiement en recette **nette des frais** (brut et frais gardés),
  classé « Maillots » si c'est une commande de maillots, « Boutique » sinon ; remboursements en négatif ;
  frais Stripe isolés en dépense « Frais bancaires ». Les **virements Stripe → banque** vont dans l'onglet
  Virements et ne comptent ni en recette ni en dépense (pas de double comptage).
- **`/depense montant categorie description justificatif date`** : catégories matériel, déplacements,
  salaires et défraiements joueurs, maillots, événements, abonnements et outils, frais bancaires, autre.
  Le justificatif (PDF ou photo) est gardé en privé sur le VPS (`data/compta`) ; le Sheet contient un lien
  vers l'admin du site (connexion admin obligatoire). Pas de Google Drive : un compte de service n'y a pas
  d'espace de stockage.
- **`/recette`** : sponsors, subventions, dons, cotisations, autre. **`/compta`** : chiffres du mois
  (ou `mois:AAAA-MM`), `annuler:N°` pour supprimer une saisie manuelle.
- **Récap mensuel** le 1er (`COMPTA_RECAP_HOUR`) dans le salon staff : solde, recettes, dépenses par
  catégorie, solde cumulé, camembert des dépenses et barres sur 6 mois.

### Mise en place

1. Créer un Google Sheet vide « Compta K13 » et le partager en **Éditeur** avec l'e-mail du compte de service
   (le même que pour les maillots). Son ID est dans l'URL : `docs.google.com/spreadsheets/d/<ID>/edit`.
2. **`.env` du VPS** : `COMPTA_CHANNEL_ID`, `COMPTA_SHEET_ID`, au besoin `COMPTA_STRIPE_SINCE`, puis redémarrer.
   Les onglets et graphiques se créent tout seuls.

## Module « Idées de contenu »

Gratuit, sans clé et sans IA payante. Chaque **lundi** (`IDEAS_POST_HOUR`, 10 h par défaut), un digest part
dans le salon comm. **Rien n'est publié automatiquement** : l'équipe choisit et crée ses posts (Studio).

- **Actu Fortnite** (fortnite-api.com, en français), **version du jeu** et **nouveaux cosmétiques**.
- **Compétitions de la semaine** (module Planning) et **derniers résultats / joueurs** (posts publiés du Studio).
- **Tendances gaming** : flux Google Trends France, filtré sur le jeu vidéo (le reste est écarté).
- **5 idées de posts** (au moins une TikTok, une X, une Instagram) : format + accroche, tirées d'une banque
  d'une cinquantaine de modèles complétés avec l'actu, sans répéter les modèles des semaines précédentes.
- **`/idees`** (rôles du Studio, réponse privée) : 5 autres idées à tout moment, `digest:True` pour le digest complet.

Une génération des idées par Claude est possible mais payante (API Anthropic) : non activée.

### Mise en place

**`.env` du VPS** : `IDEAS_CHANNEL_ID` (salon comm), puis redémarrer.

## Module « Communauté » (ex-accueil_bot)

L'ancien bot `accueil_bot` est fusionné ici : **un seul bot, un seul token**. Tout se règle dans l'admin,
onglet **Communauté** (salons, rôles, catégories de tickets, options, droits des commandes) et chaque message
du bot est modifiable dans **Textes du bot** (variables `{membre}`, `{jeu}`…). Aucune variable `.env` obligatoire.

| Fonction | Détail |
| --- | --- |
| `/grinder` | rôle grinder Fortnite / Brawl Stars, message d'accueil FR/EN dans le salon, MP au joueur |
| `/rapportvoc`, `/grind classement` | activité réelle des grinders (vocal hors AFK et sourdine, changements de salon compris, messages), score, graphique |
| Rapport hebdo | dimanche soir : classement public (#grind) + rapport staff + **paliers proposés** (boutons « Passer palier » / « Pas encore ») |
| Fidélisation | semaine validée (score ≥ objectif) → points K13 Loyalty + série 🔥, bonus toutes les 4 semaines, MP de félicitations ; « Ma progression » (`/grind moi` ou bouton du classement) : semaine, série, rang, palier suivant |
| Grinders inactifs | MP automatique après X jours sans activité (sauf absence déclarée) + alerte au staff |
| Candidatures | `/grind panneau` → boutons Fortnite / Brawl Stars → formulaire → salon privé avec les managers, tag K13 vérifié automatiquement, fiche avec Accepter / Refuser (raison en MP, nouveau essai après X jours) |
| Tickets | création, première réponse du staff et fermeture suivies (bot de tickets compris) ; relance des tickets grind sans réponse |
| Arrivée | fil privé après l'onboarding, carte de 2 lignes : « Devenir grinder » (formulaire) ou « Plus tard » ; la carte suit l'état de la candidature |
| Pronos | 6 h avant chaque cup du planning : « meilleure place K13 ? » ; clôture au départ, résolution avec les tops du Studio, points pour les bonnes réponses |
| MP | MP reçus relayés dans les logs avec ping du staff, bouton **Répondre** (ou `/reply`) |
| `/stats` + onglet Rétention | arrivées, départs, partis en < 24 h / 7 j, rétention J+1 / J+7 / J+30, activation, invitations, tickets, graphiques |
| Relance des inactifs | MP optionnel (désactivé par défaut), limité par jour |
| Invitations | les défis d'invitation ne comptent une invitation qu'après X jours de présence de l'invité (compte Discord de plus de X jours) |

Droits du bot nécessaires : **Gérer les rôles** (rôle du bot au-dessus des rôles grinders et paliers), **Gérer les salons**
(salons de candidature), **Mentionner tous les rôles**, intents *Server Members* et *Message Content*.
