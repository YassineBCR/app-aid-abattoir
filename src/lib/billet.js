import { telecharger } from "./outils";

export const contenuQr = (commande) => JSON.stringify({ id: commande.id, ticket_num: commande.ticket_num });

/** Enregistre en image le QR code affiché dans l'élément donné. */
export function telechargerQr(conteneur, numero) {
  conteneur?.querySelector("canvas")?.toBlob((image) => image && telecharger(`Grammont_Ticket_${numero}.png`, image));
}
