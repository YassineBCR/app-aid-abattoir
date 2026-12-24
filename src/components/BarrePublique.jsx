import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiCalendar, FiChevronDown, FiGrid, FiList, FiLogIn, FiLogOut, FiMoon, FiSettings, FiSun, FiUser } from "react-icons/fi";
import { useDarkMode } from "../contexts/DarkModeContext";
import { useSession } from "../contexts/SessionContext";
import { unregisterPushSubscription } from "../lib/pushNotifications";
import { supabase } from "../lib/supabase";

/** Barre du haut des pages publiques et du compte client. */
export default function BarrePublique({ transparente = false }) {
  const navigate = useNavigate();
  const { darkMode, toggleDarkMode } = useDarkMode();
  const { utilisateur, estStaff } = useSession();
  const [ouvert, setOuvert] = useState(false);
  const [defile, setDefile] = useState(false);
  const menu = useRef(null);

  useEffect(() => {
    const surDefilement = () => setDefile(window.scrollY > 20);
    const surClic = (e) => { if (!menu.current?.contains(e.target)) setOuvert(false); };
    const surTouche = (e) => { if (e.key === "Escape") setOuvert(false); };
    window.addEventListener("scroll", surDefilement, { passive: true });
    document.addEventListener("mousedown", surClic);
    document.addEventListener("keydown", surTouche);
    return () => {
      window.removeEventListener("scroll", surDefilement);
      document.removeEventListener("mousedown", surClic);
      document.removeEventListener("keydown", surTouche);
    };
  }, []);

  const deconnexion = async () => {
    setOuvert(false);
    await unregisterPushSubscription();
    await supabase.auth.signOut();
    navigate("/");
  };

  const surImage = transparente && !defile;
  const entrees = [
    ...(estStaff ? [{ vers: "/dashboard", nom: "Tableau de bord", Icone: FiGrid }] : []),
    { vers: "/reservation", nom: "Réserver", Icone: FiCalendar },
    { vers: "/mes-reservations", nom: "Mes réservations", Icone: FiList },
    { vers: "/account", nom: "Mon compte", Icone: FiSettings },
  ];

  return (
    <nav className={`fixed top-0 inset-x-0 z-50 px-4 sm:px-8 py-4 transition-colors duration-300 print:hidden ${surImage ? "text-white" : "bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-sm text-slate-800 dark:text-white"}`}>
      <div className="max-w-7xl mx-auto flex justify-between items-center gap-3">
        <Link to="/" className="text-xl sm:text-2xl font-black tracking-tighter flex items-center gap-2">
          <span className="w-8 h-8 bg-gradient-to-tr from-green-500 to-emerald-600 rounded-lg flex items-center justify-center text-white text-xs" aria-hidden="true">G</span>
          GRAMMONT
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          {utilisateur ? (
            <div className="relative" ref={menu}>
              <button onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert} aria-haspopup="menu" aria-label="Menu du compte"
                className={`flex items-center gap-2 px-3 py-2 rounded-full border ${surImage ? "bg-white/10 border-white/20" : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700"}`}>
                <FiUser />
                <span className="hidden sm:inline text-sm font-bold max-w-[10rem] truncate">{utilisateur.email?.split("@")[0]}</span>
                <FiChevronDown />
              </button>
              {ouvert && (
                <div role="menu" className="absolute top-full right-0 mt-2 w-60 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <p className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 truncate border-b border-slate-100 dark:border-slate-700">{utilisateur.email}</p>
                  {entrees.map(({ vers, nom, Icone }) => (
                    <Link key={vers} to={vers} role="menuitem" onClick={() => setOuvert(false)} className="flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-700">
                      <Icone /> {nom}
                    </Link>
                  ))}
                  <button role="menuitem" onClick={deconnexion} className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 border-t border-slate-100 dark:border-slate-700">
                    <FiLogOut /> Se déconnecter
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link to="/auth" className={`flex items-center gap-2 px-4 py-2 rounded-full font-bold text-sm ${surImage ? "bg-white text-slate-900" : "bg-emerald-600 text-white"}`}>
              <FiLogIn /> Se connecter
            </Link>
          )}
          <button onClick={toggleDarkMode} aria-label={darkMode ? "Passer en mode clair" : "Passer en mode sombre"} className="p-2 rounded-full">
            {darkMode ? <FiSun /> : <FiMoon />}
          </button>
        </div>
      </div>
    </nav>
  );
}
