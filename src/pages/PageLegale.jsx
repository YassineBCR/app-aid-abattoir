import BarrePublique from "../components/BarrePublique";
import PiedDePage from "../components/PiedDePage";
import { useSession } from "../contexts/SessionContext";

/** Texte rédigé par l'administrateur dans Paramètres. */
export default function PageLegale({ titre, texte }) {
  const { parametres } = useSession();
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100">
      <BarrePublique />
      <main className="flex-1 w-full max-w-3xl mx-auto px-6 pt-28 pb-16">
        <h1 className="text-3xl font-black mb-8">{titre}</h1>
        {parametres && (
          <p className="whitespace-pre-wrap leading-relaxed">
            {parametres[texte] || `Ce texte est en cours de rédaction. Pour toute question : ${parametres.telephone}, ${parametres.email_contact}.`}
          </p>
        )}
      </main>
      <PiedDePage />
    </div>
  );
}
