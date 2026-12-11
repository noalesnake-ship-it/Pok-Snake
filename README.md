# 🐍 PokeSnake

Jeu de cartes à collectionner : **NoaLeSnake** crée les boosters et les cartes, les joueurs les ouvrent.

## 1. Firebase (gratuit, environ 10 minutes)

1. Va sur https://console.firebase.google.com et crée un **nouveau** projet (ne réutilise pas celui d'une autre application : les règles seraient écrasées).
2. **Authentication** → Commencer → Méthode de connexion → active **E-mail/Mot de passe**.
3. **Firestore Database** → Créer une base → mode production → région en Europe.
4. Onglet **Règles** de Firestore : efface tout, colle le contenu de `firestore.rules`, puis **Publier**.
5. Roue ⚙️ → Paramètres du projet → Vos applications → icône **Web `</>`** → copie `apiKey`, `authDomain`, `projectId`, `appId` dans `firebase-config.js`.

## 2. GitHub Pages

1. Crée un dépôt `pokesnake`.
2. **Add file → Upload files** : envoie tous les fichiers à la racine.
3. **Settings → Pages** → Branch : `main`, dossier `/ (root)` → Save.
4. Le jeu sera à `https://TON-COMPTE.github.io/pokesnake/`.
5. Dans Firebase : Authentication → Paramètres → Domaines autorisés → ajoute `TON-COMPTE.github.io`.

## 3. IMPORTANT : tout de suite après la mise en ligne

Noa doit **créer le compte `NoaLeSnake` AVANT de partager le lien**.
Le premier qui prend ce pseudo devient administrateur.

Ensuite : onglet ➕ → créer un booster (nom + photo) → créer des cartes dedans.

## À savoir

- Mot de passe oublié : pas de récupération (aucun vrai e-mail). Supprime le compte dans Authentication puis recrée-le (la collection de ce compte est perdue).
- N'importe qui ayant le lien peut s'inscrire et voir les cartes : évite les photos de visages ou de lieux reconnaissables.
- Le tirage se fait dans le téléphone : un joueur qui s'y connaît pourrait tricher. Suffisant entre proches, pas pour un jeu public.
- Les photos sont réduites et rangées dans Firestore, car le stockage de fichiers Firebase demande l'offre avec carte bancaire.
- Si tu changes `CARTES_PAR_BOOSTER`, `BOOSTERS_MAX` ou `MINUTES_RECHARGE` : c'est dans `firebase-config.js`.
