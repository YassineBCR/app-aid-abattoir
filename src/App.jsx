import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useSession } from "./contexts/SessionContext";
import Home from "./pages/Home";

const Auth = lazy(() => import("./pages/Auth"));
const UpdatePassword = lazy(() => import("./pages/UpdatePassword"));
const Account = lazy(() => import("./pages/Account"));
const Reservation = lazy(() => import("./pages/Reservation"));
const MesReservations = lazy(() => import("./pages/MesReservations"));
const PaiementReussi = lazy(() => import("./pages/PaiementReussi"));
const PaiementAnnule = lazy(() => import("./pages/PaiementAnnule"));
const PageLegale = lazy(() => import("./pages/PageLegale"));
const Dashboard = lazy(() => import("./pages/Dashboard"));

const Attente = () => (
  <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900" role="status" aria-label="Chargement">
    <div className="w-12 h-12 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin" />
  </div>
);

/** Page réservée aux personnes connectées, ou à l'équipe. */
function Protegee({ equipe = false, children }) {
  const { utilisateur, chargement, estStaff } = useSession();
  const { pathname, search } = useLocation();
  if (chargement) return <Attente />;
  if (!utilisateur) return <Navigate to="/auth" replace state={{ retour: pathname + search }} />;
  if (equipe && !estStaff) return <Navigate to="/mes-reservations" replace />;
  return children;
}

export default function App() {
  return (
    <Suspense fallback={<Attente />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/auth" element={<Auth />} />
        <Route path="/update-password" element={<UpdatePassword />} />
        <Route path="/account" element={<Protegee><Account /></Protegee>} />
        <Route path="/reservation" element={<Protegee><Reservation /></Protegee>} />
        <Route path="/mes-reservations" element={<Protegee><MesReservations /></Protegee>} />
        <Route path="/paiement-reussi" element={<PaiementReussi />} />
        <Route path="/paiement-annule" element={<PaiementAnnule />} />
        <Route path="/mentions-legales" element={<PageLegale texte="mentions_legales" titre="Mentions légales" />} />
        <Route path="/conditions-de-vente" element={<PageLegale texte="conditions_vente" titre="Conditions de vente" />} />
        <Route path="/confidentialite" element={<PageLegale texte="confidentialite" titre="Confidentialité" />} />
        <Route path="/dashboard/*" element={<Protegee equipe><Dashboard /></Protegee>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
