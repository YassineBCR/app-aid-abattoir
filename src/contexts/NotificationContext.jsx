import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

const NotificationContext = createContext(null);
const COULEURS = { success: "bg-green-600", error: "bg-red-600", info: "bg-blue-600" };

export function NotificationProvider({ children }) {
  const [toast, setToast] = useState(null);
  const minuterie = useRef(null);

  // Fonctions stables : afficher un message ne relance ni les chargements ni les abonnements des écrans
  const showNotification = useCallback((message, type = "info") => {
    clearTimeout(minuterie.current);
    setToast({ message, type });
    minuterie.current = setTimeout(() => setToast(null), type === "error" ? 7000 : 4000);
  }, []);
  const valeur = useMemo(() => ({ showNotification }), [showNotification]);

  return (
    <NotificationContext.Provider value={valeur}>
      {children}
      <div aria-live="polite" role="status">
        {toast && (
          <div className={`fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md p-4 rounded-xl shadow-2xl text-white font-bold z-[9999] animate-slide-up ${COULEURS[toast.type] ?? COULEURS.info}`}>
            {toast.message}
          </div>
        )}
      </div>
    </NotificationContext.Provider>
  );
}

export const useNotification = () => useContext(NotificationContext);
