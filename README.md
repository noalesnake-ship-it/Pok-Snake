# 🐍 PokeSnake (version Supabase)

**NoaLeSnake** crée les boosters et les cartes, les joueurs les ouvrent.

## 1. Supabase

1. De préférence, crée un **nouveau projet** (l'offre gratuite en autorise 2 actifs).
2. **SQL Editor** → New query → colle tout `supabase.sql` → **Run**.
3. **Authentication → Sign In / Providers → Email** : laisse Email activé et **désactive « Confirm email »**.
4. Copie l'adresse du projet et la clé **publishable** dans `supabase-config.js`.
   Ne mets jamais la clé `secret` / `service_role` dans GitHub.

## 2. GitHub Pages

Envoie à la racine du dépôt : `index.html`, `style.css`, `app.js`, `supabase-config.js`.
Si tu avais mis l'ancienne version, supprime `firebase-config.js` et `firestore.rules`.
Puis **Settings → Pages** → branche `main`, dossier `/ (root)`.

## 3. Donner les droits admin à Noa

1. Noa ouvre le jeu et crée le compte `NoaLeSnake`.
2. Dans Supabase → SQL Editor, lance :

```sql
update public.ps_profils set admin = true where lower(pseudo) = 'noalesnake';
```

3. Noa recharge la page : l'onglet ➕ apparaît.

Si quelqu'un a pris le pseudo avant lui : supprime ce compte dans Authentication → Users, puis recommence.

## À savoir

- L'offre gratuite met le projet en pause après une semaine sans activité : relance-le depuis le tableau de bord.
- Toute personne ayant le lien du jeu peut s'inscrire et voir les cartes. Les photos sont aussi visibles par qui a leur adresse. Évite les visages.
- Mot de passe oublié : pas de récupération. Supprime le compte et recrée-le (collection perdue).
- Pour changer le nombre de boosters ou le délai : modifie `c_max`, `c_minutes`, `c_cartes` dans `supabase.sql` (ils apparaissent dans les deux fonctions) et relance le script.
