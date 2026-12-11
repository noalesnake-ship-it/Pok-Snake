// 1) Remplace ces valeurs par celles de TON projet Firebase (voir README.md)
export const firebaseConfig = {
  apiKey: "A_REMPLACER",
  authDomain: "A_REMPLACER.firebaseapp.com",
  projectId: "A_REMPLACER",
  appId: "A_REMPLACER"
};

// 2) Réglages du jeu
export const PSEUDO_ADMIN = "NoaLeSnake"; // si tu le changes, change aussi firestore.rules
export const CARTES_PAR_BOOSTER = 5;
export const BOOSTERS_MAX = 2;            // réserve maximum des joueurs
export const MINUTES_RECHARGE = 60;       // 1 booster revient toutes les X minutes
