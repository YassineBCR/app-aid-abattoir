import { Link } from "react-router-dom";
import { useSession } from "../contexts/SessionContext";

export default function PiedDePage() {
  const { parametres } = useSession();
  return (
    <footer id="contact" className="bg-slate-950 text-slate-300 py-12 px-6 print:hidden">
      <div className="max-w-7xl mx-auto grid gap-8 md:grid-cols-3 text-sm">
        <div>
          <p className="text-xl font-black text-white mb-2">GRAMMONT</p>
          <p>{parametres?.adresse}</p>
          <p>{parametres?.horaires}</p>
        </div>
        <div className="space-y-2">
          <p className="font-bold text-white">Contact</p>
          {parametres?.telephone && <p><a className="hover:text-white underline underline-offset-4" href={`tel:${parametres.telephone.replace(/\s/g, "")}`}>{parametres.telephone}</a></p>}
          {parametres?.email_contact && <p><a className="hover:text-white underline underline-offset-4" href={`mailto:${parametres.email_contact}`}>{parametres.email_contact}</a></p>}
        </div>
        <div className="flex flex-col gap-2">
          <Link className="hover:text-white" to="/conditions-de-vente">Conditions de vente</Link>
          <Link className="hover:text-white" to="/confidentialite">Confidentialité</Link>
          <Link className="hover:text-white" to="/mentions-legales">Mentions légales</Link>
        </div>
      </div>
      <p className="max-w-7xl mx-auto mt-10 pt-6 border-t border-slate-800 text-xs text-slate-400">© {new Date().getFullYear()} Abattoir Grammont</p>
    </footer>
  );
}
