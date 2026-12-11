import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, collection, doc, setDoc, addDoc, onSnapshot, writeBatch, increment }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { firebaseConfig, PSEUDO_ADMIN, CARTES_PAR_BOOSTER, BOOSTERS_MAX, MINUTES_RECHARGE } from "./firebase-config.js";

const $ = (s) => document.querySelector(s);
const RARETES = {
  commune:    { nom: "Commune",    poids: 70 },
  rare:       { nom: "Rare",       poids: 20 },
  epique:     { nom: "Épique",     poids: 8 },
  legendaire: { nom: "Légendaire", poids: 2 }
};
const RECHARGE = MINUTES_RECHARGE * 60000;
// Firebase demande un e-mail : on en fabrique un à partir du pseudo (aucun e-mail n'est envoyé)
const emailDe = (pseudo) => `${pseudo.toLowerCase()}@pokesnake.example.com`;

if (firebaseConfig.apiKey === "A_REMPLACER") {
  $("#chargement").textContent = "⚙️ Remplis d'abord le fichier firebase-config.js (voir README.md).";
  throw new Error("Configuration Firebase manquante");
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache() });

let uid = null, pseudo = "", admin = false;
let packs = [], cartes = [], possedees = {}, profil = null, packChoisi = null;
let photos = { pack: null, carte: null };
let ecoutes = [];

/* ---------- Outils ---------- */
const texte = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let minuteur;
function message(t) {
  $("#message").textContent = t;
  clearTimeout(minuteur);
  minuteur = setTimeout(() => ($("#message").textContent = ""), 3500);
}
function echec(e) { console.error(e); message("Erreur : " + (e.code || e.message)); }
function ouvrirFenetre(html) { $("#contenu").innerHTML = html; if (!$("#fenetre").open) $("#fenetre").showModal(); }
function htmlCarte(c, classe = "", nombre = 0) {
  const pouvoirs = c.pouvoirs.map((p) => `<div class="pouvoir"><span>${texte(p.nom)}</span><b>${Number(p.attaque)}</b></div>`).join("");
  return `<div class="carte ${texte(c.rarete)} ${classe}" data-carte="${texte(c.id)}">
    ${nombre > 1 ? `<i class="nombre">×${nombre}</i>` : ""}
    <div class="titre">${texte(c.nom)}</div><img src="${texte(c.image)}" alt="">
    ${pouvoirs}<div class="rang">${RARETES[c.rarete]?.nom ?? ""}</div></div>`;
}

/* ---------- Inscription / connexion ---------- */
$("#form-auth").addEventListener("submit", async (e) => {
  e.preventDefault();
  const p = $("#pseudo").value.trim(), mdp = $("#mdp").value;
  const zone = $("#erreur-auth");
  zone.textContent = "";
  if (!/^[A-Za-z0-9_]{3,20}$/.test(p)) { zone.textContent = "Pseudo : 3 à 20 lettres, chiffres ou _"; return; }
  const inscription = e.submitter?.value === "inscription";
  try {
    if (inscription) {
      localStorage.setItem("pseudo:" + p.toLowerCase(), p);
      await createUserWithEmailAndPassword(auth, emailDe(p), mdp);
    } else {
      await signInWithEmailAndPassword(auth, emailDe(p), mdp);
    }
    $("#mdp").value = "";
  } catch (err) {
    const messages = {
      "auth/email-already-in-use": "Ce pseudo est déjà pris.",
      "auth/invalid-credential": "Pseudo ou mot de passe incorrect.",
      "auth/weak-password": "Mot de passe trop court (6 minimum).",
      "auth/operation-not-allowed": "Active « E-mail / Mot de passe » dans Firebase."
    };
    zone.textContent = messages[err.code] || "Erreur : " + err.code;
  }
});
$("#btn-deconnexion").onclick = () => signOut(auth);

onAuthStateChanged(auth, (user) => {
  ecoutes.forEach((stop) => stop());
  ecoutes = [];
  $("#chargement").hidden = true;
  $("#fenetre").close();
  $("#ecran-auth").hidden = !!user;
  $("#jeu").hidden = !user;
  if (!user) return;

  uid = user.uid;
  const bas = user.email.split("@")[0];
  admin = user.email === emailDe(PSEUDO_ADMIN);
  pseudo = admin ? PSEUDO_ADMIN : localStorage.getItem("pseudo:" + bas) || bas;
  packs = []; cartes = []; possedees = {}; profil = null; packChoisi = null;
  $("#nom-joueur").textContent = (admin ? "👑 " : "🐍 ") + pseudo;
  $("#info-compte").textContent = `Connecté : ${pseudo}${admin ? " (administrateur)" : ""}`;
  $("#onglet-creer").hidden = !admin;
  afficherVue("boosters");

  ecoutes.push(
    onSnapshot(collection(db, "packs"), (s) => {
      packs = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.cree - a.cree);
      afficherTout();
    }, echec),
    onSnapshot(collection(db, "cartes"), (s) => {
      cartes = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.cree - b.cree);
      afficherTout();
    }, echec),
    onSnapshot(collection(db, "joueurs", uid, "collection"), (s) => {
      possedees = Object.fromEntries(s.docs.map((d) => [d.id, d.data().nombre]));
      afficherCollection();
    }, echec),
    onSnapshot(doc(db, "joueurs", uid), { includeMetadataChanges: true }, (s) => {
      if (s.exists()) {
        profil = s.data();
        if (!admin) {
          pseudo = profil.pseudo;
          $("#nom-joueur").textContent = "🐍 " + pseudo;
          $("#info-compte").textContent = "Connecté : " + pseudo;
        }
      } else if (!s.metadata.fromCache) setDoc(s.ref, { pseudo, stock: BOOSTERS_MAX, depuis: Date.now() }).catch(echec);
      afficherReserve();
    }, echec)
  );
});

/* ---------- Navigation ---------- */
function afficherVue(nom) {
  document.querySelectorAll(".vue").forEach((v) => (v.hidden = v.id !== "vue-" + nom));
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("actif", b.dataset.vue === nom));
  window.scrollTo(0, 0);
  if (nom === "boosters") afficherPacks();
}
document.querySelectorAll("nav button").forEach((b) => (b.onclick = () => afficherVue(b.dataset.vue)));
$("#btn-fermer").onclick = () => $("#fenetre").close();
document.addEventListener("click", (e) => {
  const el = e.target.closest(".apercu [data-carte], .grille [data-carte]");
  const c = el && cartes.find((x) => x.id === el.dataset.carte);
  if (c) ouvrirFenetre(htmlCarte(c, "grande"));
});

/* ---------- Réserve de boosters ---------- */
function reserveActuelle() {
  if (!profil) return { stock: 0, depuis: Date.now() };
  const maintenant = Date.now();
  const gagnes = Math.max(0, Math.floor((maintenant - profil.depuis) / RECHARGE));
  const stock = Math.min(BOOSTERS_MAX, profil.stock + gagnes);
  const depuis = stock >= BOOSTERS_MAX ? maintenant : profil.depuis + gagnes * RECHARGE;
  return { stock, depuis };
}
function afficherReserve() {
  const { stock, depuis } = reserveActuelle();
  let t = "∞ boosters";
  if (!admin) {
    t = `🎁 ${stock}/${BOOSTERS_MAX}`;
    if (profil && stock < BOOSTERS_MAX) t += ` · +1 dans ${Math.ceil((depuis + RECHARGE - Date.now()) / 60000)} min`;
  }
  $("#reserve").textContent = t;
  const vide = !cartes.some((c) => c.packId === packChoisi);
  $("#btn-ouvrir").disabled = vide || (!admin && stock < 1);
}
setInterval(() => uid && afficherReserve(), 10000);

/* ---------- Boosters ---------- */
function afficherTout() { afficherPacks(); afficherCollection(); afficherGestion(); }

function afficherPacks() {
  if (!packs.some((p) => p.id === packChoisi)) packChoisi = packs[0]?.id ?? null;
  $("#packs").innerHTML = packs.map((p) =>
    `<button class="pack ${p.id === packChoisi ? "choisi" : ""}" data-pack="${texte(p.id)}">
      <img src="${texte(p.image)}" alt=""><b>${texte(p.nom)}</b></button>`).join("");
  document.querySelectorAll(".pack").forEach((b) => (b.onclick = () => choisirPack(b.dataset.pack)));
  choisirPack(packChoisi);
}
function choisirPack(id) {
  packChoisi = id;
  document.querySelectorAll(".pack").forEach((b) => b.classList.toggle("choisi", b.dataset.pack === id));
  document.querySelector(".pack.choisi")?.scrollIntoView({ inline: "center", block: "nearest" });
  const contenu = cartes.filter((c) => c.packId === id);
  $("#apercu").innerHTML = contenu.map((c) => htmlCarte(c)).join("");
  $("#apercu").hidden = !contenu.length;
  $("#aide-pack").textContent = !packs.length
    ? (admin ? "Crée ton premier booster dans l'onglet ➕" : "Pas encore de booster. Reviens bientôt !")
    : !contenu.length ? "Ce booster ne contient pas encore de carte." : "";
  afficherReserve();
}

// Quand on fait glisser les boosters, celui du milieu devient le booster choisi
let finGlisse;
$("#packs").addEventListener("scroll", () => {
  clearTimeout(finGlisse);
  finGlisse = setTimeout(() => {
    const zone = $("#packs").getBoundingClientRect();
    if (!zone.width) return;
    const milieu = zone.left + zone.width / 2;
    const ecart = (b) => Math.abs(b.getBoundingClientRect().left + b.offsetWidth / 2 - milieu);
    const proche = [...document.querySelectorAll(".pack")].sort((a, b) => ecart(a) - ecart(b))[0];
    if (proche && proche.dataset.pack !== packChoisi) choisirPack(proche.dataset.pack);
  }, 150);
});

// Probabilités calculées seulement avec les raretés présentes dans le booster
function chances(contenu) {
  const presentes = Object.keys(RARETES).filter((r) => contenu.some((c) => c.rarete === r));
  const total = presentes.reduce((s, r) => s + RARETES[r].poids, 0);
  return presentes.map((r) => [r, RARETES[r].poids / total]);
}
function tirer(contenu) {
  const liste = chances(contenu);
  let n = Math.random(), rarete = liste[liste.length - 1][0];
  for (const [r, p] of liste) { if (n < p) { rarete = r; break; } n -= p; }
  const choix = contenu.filter((c) => c.rarete === rarete);
  return choix[Math.floor(Math.random() * choix.length)];
}
$("#btn-chances").onclick = () => {
  const liste = chances(cartes.filter((c) => c.packId === packChoisi));
  ouvrirFenetre("<h2>Chances par carte tirée</h2>" + (liste.length
    ? liste.map(([r, p]) => `<p>${RARETES[r].nom} : <b>${(p * 100).toFixed(1)} %</b></p>`).join("")
    : "<p>Aucune carte pour l'instant.</p>"));
};

$("#btn-ouvrir").onclick = () => {
  const contenu = cartes.filter((c) => c.packId === packChoisi);
  const { stock, depuis } = reserveActuelle();
  if (!contenu.length || (!admin && (!profil || stock < 1))) return;

  const tirage = Array.from({ length: CARTES_PAR_BOOSTER }, () => tirer(contenu));
  const lot = writeBatch(db);
  const comptes = {};
  tirage.forEach((c) => (comptes[c.id] = (comptes[c.id] || 0) + 1));
  for (const [id, n] of Object.entries(comptes))
    lot.set(doc(db, "joueurs", uid, "collection", id), { nombre: increment(n) }, { merge: true });
  if (!admin) {
    profil = { ...profil, stock: stock - 1, depuis };
    lot.set(doc(db, "joueurs", uid), profil);
  }
  lot.commit().catch(echec);
  afficherReserve();

  let i = 0;
  const montrer = () => {
    ouvrirFenetre(`<p>Carte ${i + 1} / ${tirage.length}</p>${htmlCarte(tirage[i], "grande")}
      ${i < tirage.length - 1 ? '<button id="suivante" class="btn principal" style="margin-top:14px">Carte suivante</button>' : "<p>🎉 Ajoutées à ta collection !</p>"}`);
    const s = $("#suivante");
    if (s) s.onclick = () => { i++; montrer(); };
  };
  montrer();
};

/* ---------- Collection ---------- */
function afficherCollection() {
  const obtenues = cartes.filter((c) => possedees[c.id]).length;
  $("#titre-collection").textContent = `Ma collection (${obtenues}/${cartes.length})`;
  $("#grille").innerHTML = packs.map((p) => {
    const contenu = cartes.filter((c) => c.packId === p.id);
    if (!contenu.length) return "";
    return `<h3>${texte(p.nom)}</h3>` + contenu.map((c) =>
      possedees[c.id] ? htmlCarte(c, "", possedees[c.id]) : '<div class="manquante">?</div>').join("");
  }).join("") || "<p>Aucune carte pour l'instant.</p>";
}

/* ---------- Administration ---------- */
$("#carte-rarete").innerHTML = Object.entries(RARETES).map(([k, r]) => `<option value="${k}">${r.nom}</option>`).join("");

// Réduit la photo pour qu'elle tienne dans la base gratuite
async function compresser(fichier) {
  const url = URL.createObjectURL(fichier);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let cote = 700, resultat;
    do {
      const k = Math.min(1, cote / Math.max(img.naturalWidth, img.naturalHeight));
      const toile = document.createElement("canvas");
      toile.width = Math.round(img.naturalWidth * k);
      toile.height = Math.round(img.naturalHeight * k);
      toile.getContext("2d").drawImage(img, 0, 0, toile.width, toile.height);
      resultat = toile.toDataURL("image/jpeg", 0.75);
      cote = Math.round(cote * 0.8);
    } while (resultat.length > 200000 && cote > 100);
    return resultat;
  } finally { URL.revokeObjectURL(url); }
}
function viderPhoto(cible) {
  photos[cible] = null;
  $(`#${cible}-photo`).hidden = true;
  $(`#${cible}-photo`).removeAttribute("src");
}
document.querySelectorAll("input[type=file]").forEach((champ) => {
  champ.onchange = async () => {
    const f = champ.files[0], cible = champ.dataset.cible;
    champ.value = "";
    if (!f) return;
    try {
      photos[cible] = await compresser(f);
      $(`#${cible}-photo`).src = photos[cible];
      $(`#${cible}-photo`).hidden = false;
    } catch { message("Impossible de lire cette image."); }
  };
});

async function envoyer(formulaire, action, succes) {
  const bouton = formulaire.querySelector("button:not([type=button])");
  bouton.disabled = true;
  try { await action(); formulaire.reset(); message(succes); }
  catch (e) { echec(e); }
  finally { bouton.disabled = false; }
}
$("#form-pack").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!photos.pack) return message("Ajoute une photo pour le booster.");
  envoyer(e.target, async () => {
    await addDoc(collection(db, "packs"), { nom: $("#pack-nom").value.trim(), image: photos.pack, cree: Date.now() });
    viderPhoto("pack");
  }, "Booster créé ✅");
});
$("#form-carte").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!photos.carte) return message("Ajoute une photo pour la carte.");
  const packId = $("#carte-pack").value;
  envoyer(e.target, async () => {
    await addDoc(collection(db, "cartes"), {
      nom: $("#carte-nom").value.trim(),
      packId,
      rarete: $("#carte-rarete").value,
      image: photos.carte,
      pouvoirs: [1, 2].map((n) => ({ nom: $(`#p${n}-nom`).value.trim(), attaque: Number($(`#p${n}-att`).value) })),
      cree: Date.now()
    });
    viderPhoto("carte");
  }, "Carte créée ✅").then(() => ($("#carte-pack").value = packId));
});

function afficherGestion() {
  if (!admin) return;
  const choix = $("#carte-pack").value;
  $("#carte-pack").innerHTML = packs.map((p) => `<option value="${texte(p.id)}">${texte(p.nom)}</option>`).join("");
  if (packs.some((p) => p.id === choix)) $("#carte-pack").value = choix;

  $("#liste-packs").innerHTML = packs.map((p) =>
    `<div class="ligne"><b>🎁 ${texte(p.nom)}</b><button data-suppr="packs" data-id="${texte(p.id)}">Supprimer</button></div>` +
    cartes.filter((c) => c.packId === p.id).map((c) =>
      `<div class="ligne"><span>↳ ${texte(c.nom)}</span><button data-suppr="cartes" data-id="${texte(c.id)}">Supprimer</button></div>`).join("")
  ).join("") || "<p>Aucun booster.</p>";
}
$("#liste-packs").addEventListener("click", async (e) => {
  const { suppr, id } = e.target.dataset;
  if (!suppr || !window.confirm(suppr === "packs" ? "Supprimer ce booster et toutes ses cartes ?" : "Supprimer cette carte ?")) return;
  const lot = writeBatch(db);
  lot.delete(doc(db, suppr, id));
  if (suppr === "packs") cartes.filter((c) => c.packId === id).forEach((c) => lot.delete(doc(db, "cartes", c.id)));
  lot.commit().catch(echec);
});
