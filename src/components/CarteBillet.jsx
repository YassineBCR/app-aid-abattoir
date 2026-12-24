import { useRef } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { FiCalendar, FiDownload, FiUser } from "react-icons/fi";
import { contenuQr, telechargerQr } from "../lib/billet";
import { euros, formatJour, heure, nomDuJour, statutMetier } from "../lib/outils";

const STATUTS = {
  attente: ["En attente de paiement", "bg-slate-100 text-slate-700"],
  reserve: ["Réservé, acompte payé", "bg-orange-100 text-orange-800"],
  paye: ["Totalement payé", "bg-blue-100 text-blue-800"],
  bouclee: ["Agneau attribué", "bg-emerald-100 text-emerald-800"],
  annule: ["Annulé", "bg-red-100 text-red-800"],
};
const ETAPES = { arrive: "Vous êtes enregistré à l'accueil", sacrifie: "Sacrifice effectué", pret: "Votre agneau est prêt, présentez-vous au retrait", remis: "Agneau remis" };

/** Billet d'une place : créneau, paiement et QR code à présenter à l'arrivée. */
export default function CarteBillet({ commande, jours, children }) {
  const qr = useRef(null);
  const statut = statutMetier(commande);
  const [libelle, couleur] = STATUTS[statut];
  const creneau = commande.creneaux_horaires;
  const reste = Math.max(0, (commande.montant_total_cents || 0) - (commande.montant_paye_cents || 0));
  const valable = !["annule", "attente"].includes(statut);

  return (
    <article className="bg-white dark:bg-slate-800 rounded-3xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-slate-800 dark:text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 text-white px-6 py-4">
        <h2 className="text-xl font-black">Ticket n° {commande.ticket_num}</h2>
        <span className={`px-3 py-1 rounded-full text-xs font-bold ${couleur}`}>{libelle}</span>
      </header>
      {ETAPES[commande.etape] && <p className="bg-emerald-600 text-white px-6 py-3 font-bold">{ETAPES[commande.etape]}</p>}
      <div className="p-6 grid gap-6 sm:grid-cols-[1fr_auto]">
        <dl className="grid grid-cols-2 gap-4 content-start">
          <div className="col-span-2">
            <dt className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1"><FiUser /> Pour le sacrifice de</dt>
            <dd className="font-bold text-lg">{commande.sacrifice_name}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1"><FiCalendar /> Passage (heure indicative)</dt>
            <dd className="font-bold">{creneau ? `${nomDuJour(jours, creneau.date)}, ${formatJour(creneau.date)} à ${heure(creneau.heure_debut)}` : "Créneau à définir"}</dd>
          </div>
          <div><dt className="text-xs text-slate-500 dark:text-slate-400">Catégorie</dt><dd className="font-bold">{commande.categorie}</dd></div>
          <div><dt className="text-xs text-slate-500 dark:text-slate-400">Prix</dt><dd className="font-bold">{euros(commande.montant_total_cents)}</dd></div>
          <div><dt className="text-xs text-slate-500 dark:text-slate-400">Déjà payé</dt><dd className="font-bold text-emerald-700 dark:text-emerald-400">{euros(commande.montant_paye_cents)}</dd></div>
          {statut !== "annule" && <div><dt className="text-xs text-slate-500 dark:text-slate-400">Reste à payer sur place</dt><dd className="font-bold">{euros(reste)}</dd></div>}
        </dl>
        {valable && (
          <div className="flex flex-col items-center gap-3">
            <div ref={qr} className="bg-white p-3 rounded-xl border border-slate-200">
              <QRCodeCanvas value={contenuQr(commande)} size={320} level="M" marginSize={1} style={{ width: 150, height: 150 }} title={`QR code du ticket ${commande.ticket_num}`} />
            </div>
            <button onClick={() => telechargerQr(qr.current, commande.ticket_num)} className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-400 print:hidden">
              <FiDownload /> Télécharger
            </button>
          </div>
        )}
      </div>
      {children && <footer className="px-6 pb-6 flex flex-wrap gap-3 print:hidden">{children}</footer>}
    </article>
  );
}
