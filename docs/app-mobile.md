# App mobile Esport Tycoon (App Store + Google Play)

L'app est une coquille native (Capacitor, dossier `mobile/`) qui charge le jeu depuis le serveur
(`https://loyalty.k13-esport.com/app`) et lui ajoute ce que seul le natif sait faire :

| Fonction | Outil | Côté serveur |
|---|---|---|
| Connexion invité, Apple, Google | Capgo Social Login + secret gardé sur le téléphone | `backend/routes/app.js`, `backend/services/app-store.js` |
| Achats intégrés (gemmes, offres, lots de packs) | RevenueCat | webhook `POST /api/app/revenuecat` |
| Pubs récompensées | AdMob | mêmes limites que sur le web (admin Tycoon) |
| Suppression du compte (exigée par Apple) | écran « Mon compte » | `POST /api/app/account/delete` |

Une mise à jour du jeu (serveur) arrive tout de suite dans l'app, sans repasser par la validation Apple.
Il ne faut recompiler l'app que si on change le dossier `mobile/` (plugins, icône, réglages natifs).

Les invités jouent normalement mais **le mercato entre joueurs demande une partie sauvegardée** (Apple ou Google) :
ça empêche de créer des comptes jetables pour s'envoyer des cartes.

## 1. Apple (une seule fois)

1. **Identifiant de l'app** : developer.apple.com → Certificates, Identifiers & Profiles → Identifiers → « + » → App IDs → App.
   Bundle ID : `com.esporttycoon.game`. Coche **Sign In with Apple**. (Pour un autre Bundle ID : changer `appId` dans
   `mobile/capacitor.config.json` et `PRODUCT_BUNDLE_IDENTIFIER` dans `mobile/ios/App/App.xcodeproj/project.pbxproj`.)
2. **L'app dans App Store Connect** : appstoreconnect.apple.com → Apps → « + » → Nouvelle app, iOS, nom « Esport Tycoon »
   (ou un autre s'il est pris), le Bundle ID ci-dessus, SKU au choix.
3. **Clé API pour compiler sans Mac** : App Store Connect → Utilisateurs et accès → Intégrations → API App Store Connect →
   « + », rôle **Gestionnaire d'apps**. Télécharge le fichier `.p8` (une seule fois possible), note l'**ID de clé** et l'**ID de l'émetteur**.
4. **Team ID** : developer.apple.com → Membership details.
5. **Secrets GitHub** (repo → Settings → Secrets and variables → Actions) :
   `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (tout le contenu du fichier .p8), `APPLE_TEAM_ID`.

## 2. Compiler et tester sur l'iPhone

- Pousser un tag : `git tag app-v1.0.0 && git push origin app-v1.0.0` (ou Actions → « App mobile » → Run workflow, une fois le
  fichier sur `main`).
- GitHub compile sur un Mac dans le cloud (~15 min) et envoie l'app sur **TestFlight**.
- Sur l'iPhone : installer l'app **TestFlight**, accepter l'invitation (App Store Connect → TestFlight → testeurs internes).

## 3. Serveur (.env du VPS)

```
APP_BUNDLE_ID=com.esporttycoon.game
# Achats (RevenueCat → API keys, clés publiques « public app-specific »)
REVENUECAT_IOS_KEY=appl_...
REVENUECAT_ANDROID_KEY=goog_...
REVENUECAT_WEBHOOK_SECRET=une-longue-phrase-secrete
# Pubs (AdMob → blocs d'annonces « Avec récompense »)
# (déjà réglés par défaut : app iOS ~7311867311 bloc /5193979593, app Android ~8147445991 bloc /8401587708)
ADMOB_TEST=1            # 0 quand tout marche, pour gagner de l'argent
# Connexion Google (Google Cloud → Identifiants → ID clients OAuth : Web, iOS, Android)
GOOGLE_WEB_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_IOS_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_CLIENT_IDS=web,ios,android   # les 3 identifiants séparés par des virgules
```

Et dans l'admin Tycoon : « Pubs récompensées » → Activer (l'identifiant ca-pub n'est utile que pour le site web).

## 4. Achats intégrés

1. App Store Connect → l'app → Achats intégrés → créer des **consommables** avec exactement ces identifiants :

| Identifiant | Prix | Contenu |
|---|---|---|
| `gg_gems_p1` | 4,99 € | 500 gemmes |
| `gg_gems_p2` | 9,99 € | 1 100 gemmes |
| `gg_gems_p3` | 19,99 € | 2 400 gemmes |
| `gg_gems_p4` | 49,99 € | 6 500 gemmes |
| `gg_gems_starter` | 1,99 € | pack de départ : 300 gemmes + tenue Rookie (une fois par compte) |
| `gg_offer_199` | 1,99 € | offre du moment à 1,99 € (contenu fixé par le serveur) |
| `gg_offer_299` | 2,99 € | offre du moment à 2,99 € |
| `gg_offer_499` | 4,99 € | offre du moment à 4,99 € |

2. Accord « Apps payantes » signé et coordonnées bancaires remplies (App Store Connect → Business), sinon les achats ne marchent pas.
3. RevenueCat (gratuit jusqu'à 2 500 $/mois) : nouveau projet, ajouter l'app iOS (Bundle ID + clé « In-App Purchase » .p8
   d'App Store Connect), puis Android plus tard. Importer les 8 produits (créés dans App Store Connect le 25/12/2026).
4. RevenueCat → Integrations → Webhooks : URL `https://loyalty.k13-esport.com/api/app/revenuecat` (pendant les tests :
   `https://dev.loyalty.k13-esport.com/api/app/revenuecat`, valeurs dans `~/k13-loyalty-dev/.env.dev.local`),
   en-tête Authorization = la valeur de `REVENUECAT_WEBHOOK_SECRET`.

## 5. Android (Play Store)

1. Compte Google Play Console (25 $ une fois), créer l'app.
2. Clé de signature d'envoi : `keytool -genkey -v -keystore upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload`
   (Java installé suffit). Garder le fichier et les mots de passe en lieu sûr.
3. Secrets GitHub : `ANDROID_KEYSTORE_B64` (le fichier en base64 : `base64 -w0 upload.jks`), `ANDROID_KEYSTORE_PASSWORD`,
   `ANDROID_KEY_ALIAS` (`upload`), `ANDROID_KEY_PASSWORD`.
4. Le workflow produit un fichier `.aab` (onglet Actions → l'exécution → Artifacts) à envoyer dans Play Console → Tests internes.

## Avant la soumission

- Pages légales de l app : `/app/confidentialite` et `/app/conditions` (régler `APP_CONTACT_EMAIL` et `APP_PUBLISHER` dans le .env).
- Captures d'écran (iPhone 6,9" et 6,5"), description, mots-clés, catégorie Jeux > Simulation, âge (achats + pubs).
- Questionnaire « App Privacy » : identifiants (compte), achats, données d'usage, identifiant publicitaire (AdMob).
- Un nom de domaine neutre pour le jeu (ex. play.esporttycoon.gg) : changer `server.url` dans `mobile/capacitor.config.json`.

## État au 25/12/2026 (envoi App Store)
- Prod à jour ; les versions compilées chargent la prod (variable de dépôt `APP_URL` pour viser dev). Version 14 rattachée à la 1.0.
- RevenueCat : l'avertissement d'achat pointe sur la prod. App iPhone seulement (pas d'iPad).
- Fiche remplie : textes, 6 captures (2 tailles), Jeux > Simulation / Stratégie, 13+, gratuit, 173 pays (sans Brésil ni Chine) ; Belgique ouverte SANS achats : fermés chez Apple sur les 8 produits et masqués dans la boutique (`NO_SALE` dans native.js), publication manuelle.
- Avant l'envoi : clés RevenueCat dans le `.env` prod, test d'achat TestFlight, puis `ADMOB_TEST=0`. Laisser `IAP_ALLOW_SANDBOX` absent pendant la vérification (Apple achète en bac à sable).
- Site fermé au public jusqu'au 16/01/2027 00:00 (Paris) : `services/ouverture.js`, compte à rebours, s'ouvre tout seul. L'app n'est pas concernée ; un admin connecté garde l'accès. Changer la date : `SITE_OPEN_AT=2027-01-16T18:00:00+01:00` dans le `.env`.
- App publiée sur l'App Store le 27/12/2026 (accès anticipé, sans annonce) ; message dans le jeu jusqu'à l'ouverture (`V.early`).
- Reset d'ouverture : admin → Tycoon → « Reset d'ouverture » (`services/tycoon-reset.js`), le 15/01 au soir avant minuit (bloqué ensuite). Achats réels rendus en gemmes (4,99 € = 500), achats de test ignorés, sauvegarde dans `data/backups`. Puis `ADMOB_TEST=0`.

## Version 1.1 (préparée le 31/12/2026)

- Langues de l'app déclarées : anglais et français (`CFBundleLocalizations` + `fr.lproj` / `en.lproj`). La 1.0 n'affichait que « Anglais » sur l'App Store.
- Fiche en deux langues (français, anglais) avec des images par langue ; adresse marketing `https://loyalty.k13-esport.com` (lue par AdMob pour app-ads.txt).
- Jeu : matériel par salle (partagé par l'équipe), note du joueur plus importante, pannes à réparer. Les anciennes parties gardent le meilleur niveau de chaque objet par équipe.
- 9 langues : français, anglais, espagnol, portugais, allemand, japonais, coréen, chinois simplifié et traditionnel. Le jeu suit la langue du téléphone (`frontend/public/js/lang.js`), réglable dans « Mon compte ». Traductions : `frontend/public/js/lang/<code>.js` (texte anglais → texte traduit) ; ce qui manque s'affiche en anglais. iOS ne donne au jeu que les langues déclarées dans `Info.plist`.

## Pubs et gains (01/01/2027)
- Bouton vert « Gratuit » toujours visible au QG tant qu'il reste des pubs (`adBubble`, `openAds` dans tycoon.js) : ×2 pendant 30 min ou 20 min de pièces.
- `native.js` prépare la pub d'avance (`warmAd`) ; résultat donné à la fermeture, quel que soit l'ordre des signaux d'AdMob. `tycoon-ads.js` affiche l'attente. Chaque pub vue porte un numéro : le serveur la paie une seule fois, même si la réponse se perd.
- `tycoon-pop.js` : gains sur fond transparent qui montent vers le solde, à la place des bandeaux verts.
- Logo : `frontend/public/img/app/logo.svg` (Kanit ExtraBold Italic en tracés, licence OFL). `mobile/assets/splash*.png` refaits : visibles à la prochaine version de l'app.
