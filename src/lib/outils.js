/** 38000 → "380.00" */
export const montant = (centimes) => ((Number(centimes) || 0) / 100).toFixed(2);
export const euros = (centimes) => `${montant(centimes).replace(".", ",")} €`;

/** Lit une saisie en euros ("183,51" ou "183.51") et la donne en centimes, ou null si elle est invalide. */
export function enCentimes(saisie) {
  const texte = String(saisie ?? "").replace(/\s|€/g, "").replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$/.test(texte)) return null;
  return Math.round(Number(texte) * 100);
}

/** Une date "2027-05-17" lue en heure locale, sans décalage de fuseau. */
export const dateLocale = (jour) => new Date(`${jour}T12:00:00`);
export const formatJour = (jour, options = { weekday: "long", day: "numeric", month: "long" }) =>
  jour ? dateLocale(jour).toLocaleDateString("fr-FR", options) : "";

export function nomDuJour(jours, date) {
  const jour = jours.find((j) => j.date_fete === date);
  if (jour) return `Jour ${jour.numero}`;
  return date ? formatJour(date, { day: "2-digit", month: "2-digit", year: "numeric" }) : "Sans créneau";
}

/** Date locale au format "2027-05-17", pour les champs date et les comparaisons par jour. */
export const dateDuJour = (instant = Date.now()) => new Date(instant).toLocaleDateString("sv-SE");

export const heure = (h) => h?.slice(0, 5) ?? "";
export const nomDuCreneau = (jours, creneau) =>
  creneau ? `${nomDuJour(jours, creneau.date)} à ${heure(creneau.heure_debut)}` : "Sans créneau";

export const estLibre = (commande) => commande?.statut === "disponible";

/** Statut affiché. La base tient `statut` à jour à partir de la comptabilité. */
export function statutMetier({ statut }) {
  switch (statut) {
    case "disponible": return "libre";
    case "acompte_paye": return "reserve";
    case "paye_integralement":
    case "validee": return "paye";
    case "bouclee": return "bouclee";
    case "annule":
    case "annulee": return "annule";
    default: return "attente";
  }
}

/** Statuts de la base correspondant à un statut affiché, pour filtrer côté serveur. */
export const STATUTS_BASE = {
  attente: ["en_attente", "en_attente_caisse"],
  reserve: ["acompte_paye"],
  paye: ["paye_integralement", "validee"],
  bouclee: ["bouclee"],
  annule: ["annule", "annulee"],
};

export function calculerFinances(historique, totalCents) {
  let encaisse = 0;
  let annule = 0;
  for (const { montant_cents: m, type_mouvement: type } of historique) {
    if (type === "encaissement") encaisse += m;
    else if (type === "annulation") annule -= m;
  }
  const total = Number(totalCents) || 0;
  const net = encaisse - annule;
  const reste = Math.max(0, total - net);
  return {
    totalEncaisseCents: encaisse, totalAnnuleCents: annule, netEncaisseCents: net, prixVenteCents: total, resteAPayerCents: reste,
    totalEncaisse: encaisse / 100, totalAnnule: annule / 100, netEncaisse: net / 100, prixVente: total / 100, resteAPayer: reste / 100,
    estSolde: total > 0 && reste === 0,
  };
}

/**
 * Filtre `or` de Supabase pour chercher un texte dans plusieurs colonnes.
 * Les guillemets protègent les virgules et les parenthèses de la saisie.
 */
export function filtreRecherche(texte, colonnes) {
  const motif = `%${texte.trim().replace(/[\\%_]/g, "\\$&")}%`;
  const valeur = `"${motif.replace(/["\\]/g, "\\$&")}"`;
  return colonnes.map((c) => `${c}.ilike.${valeur}`).join(",");
}

const TELEPHONE = /^(?:(?:\+|00)33|0)[1-9]\d{8}$/;
export const telephoneValide = (numero) => TELEPHONE.test(numero.replace(/[\s.-]/g, ""));
export const emailValide = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

/** Lit un QR code de billet, ancien ou nouveau format. */
export function lireQrCode(resultat) {
  const brut = resultat?.[0]?.rawValue;
  if (!brut) return null;
  try {
    const contenu = JSON.parse(brut);
    if (contenu && typeof contenu === "object") return { id: contenu.id, ticket: contenu.ticket_num ?? contenu.ticket };
  } catch {
    // Ce n'est pas du JSON : numéro seul
  }
  return /^\d+$/.test(brut.trim()) ? { ticket: Number(brut) } : null;
}

const cellule = (valeur) => {
  let texte = String(valeur ?? "");
  // Un texte qui commence par = + - @ serait exécuté comme une formule par Excel
  if (/^[=+\-@]/.test(texte) && !/^[+-]?\d+([.,]\d+)?$/.test(texte)) texte = `'${texte}`;
  return `"${texte.replace(/"/g, '""')}"`;
};

export function telechargerCsv(nom, entetes, lignes) {
  const contenu = [entetes, ...lignes].map((l) => l.map(cellule).join(";")).join("\r\n");
  telecharger(nom, new Blob(["\uFEFF", contenu], { type: "text/csv;charset=utf-8" }));
}

export function telecharger(nom, blob) {
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(blob);
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
}
