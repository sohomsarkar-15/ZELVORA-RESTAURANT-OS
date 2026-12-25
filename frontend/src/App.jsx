import React, { useEffect, useState } from "react";
import { api, getAuthToken, setAuthToken } from "./api";
import PortalLanding from "./components/PortalLanding";
import RestaurantDashboard from "./components/RestaurantDashboard";
import CustomerQRView from "./components/CustomerQRView";

const OWNER_MODE_KEY = "zaica_app_owner_mode";
const OWNER_HOME_TOKEN_KEY = "zaica_app_owner_home_token";

function isRestoringOwnerMode() {
  try {
    return sessionStorage.getItem(OWNER_MODE_KEY) === "true";
  } catch {
    return false;
  }
}

function readInitialRoute() {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get("mode");
  const restaurant = params.get("restaurant");
  const table = params.get("table") || "T01";
  const qr = params.get("qr") || "";
  if (mode === "customer" && restaurant) {
    return { view: "customer", slug: restaurant, table, qr };
  }
  return { view: "portal", slug: "", table: "T01", qr: "" };
}

export default function App() {
  const initial = readInitialRoute();
  const [view, setView] = useState(initial.view); // 'portal' | 'admin' | 'customer'
  const [restaurants, setRestaurants] = useState([]);
  const [activeRestaurant, setActiveRestaurant] = useState(null);
  const [actor, setActor] = useState(null);
  const [qrTarget, setQrTarget] = useState({ slug: initial.slug, table: initial.table, qr: initial.qr });
  const [apiError, setApiError] = useState("");
  const [restoring, setRestoring] = useState(Boolean(getAuthToken()) && initial.view !== "customer");
  const [appOwnerMode, setAppOwnerMode] = useState(isRestoringOwnerMode);

  const loadRestaurants = async () => {
    try {
      const list = await api.listRestaurants();
      setRestaurants(list);
      setApiError("");
    } catch (e) {
      setApiError(e.message);
    }
  };

  useEffect(() => {
    loadRestaurants();
    if (getAuthToken() && initial.view !== "customer") {
      api
        .me()
        .then((me) => {
          setActiveRestaurant(me);
          setActor(me.actor || { role: "OWNER", name: me.owner_name, email: me.owner_email });
          setView("admin");
        })
        .catch(() => {
          api.logout();
        })
        .finally(() => setRestoring(false));
    } else {
      setRestoring(false);
    }
  }, []);

  const openCustomerQR = (slug, table = "T01", qr = "") => {
    setQrTarget({ slug, table, qr });
    setView("customer");
    const url = new URL(window.location.href);
    url.searchParams.set("mode", "customer");
    url.searchParams.set("restaurant", slug);
    url.searchParams.set("table", table);
    if (qr) url.searchParams.set("qr", qr);
    else url.searchParams.delete("qr");
    window.history.replaceState({}, "", url.toString());
  };

  const exitToPortal = () => {
    setView("portal");
    const url = new URL(window.location.href);
    url.searchParams.delete("mode");
    url.searchParams.delete("restaurant");
    url.searchParams.delete("table");
    url.searchParams.delete("qr");
    window.history.replaceState({}, "", url.toString());
    loadRestaurants();
  };

  const handleSignOut = () => {
    api.logout();
    try {
      sessionStorage.removeItem(OWNER_MODE_KEY);
      sessionStorage.removeItem(OWNER_HOME_TOKEN_KEY);
    } catch {
      // Session storage is optional; the authenticated token is still cleared.
    }
    setAppOwnerMode(false);
    setActiveRestaurant(null);
    setActor(null);
    exitToPortal();
  };

  const manageRestaurantConsole = async (restaurant) => {
    const currentToken = getAuthToken();
    const wasInOwnerMode = appOwnerMode;
    try {
      const result = await api.adminImpersonate(restaurant.slug);
      if (!wasInOwnerMode) sessionStorage.setItem(OWNER_HOME_TOKEN_KEY, currentToken);
      sessionStorage.setItem(OWNER_MODE_KEY, "true");
      setAuthToken(result.token);
      setAppOwnerMode(true);
      setActiveRestaurant(result.restaurant);
      setActor(result.actor);
      setView("admin");
    } catch (error) {
      if (!wasInOwnerMode) {
        try {
          sessionStorage.removeItem(OWNER_HOME_TOKEN_KEY);
          sessionStorage.removeItem(OWNER_MODE_KEY);
        } catch {
          // Ignore optional storage cleanup failures.
        }
      }
      throw error;
    }
  };

  const exitAppOwnerMode = async () => {
    try {
      const homeToken = sessionStorage.getItem(OWNER_HOME_TOKEN_KEY);
      if (!homeToken) throw new Error("App Owner session could not be restored. Please sign in again.");
      setAuthToken(homeToken);
      const me = await api.me();
      sessionStorage.removeItem(OWNER_HOME_TOKEN_KEY);
      sessionStorage.removeItem(OWNER_MODE_KEY);
      setAppOwnerMode(false);
      setActiveRestaurant(me);
      setActor(me.actor || { role: "SUPER_ADMIN", name: me.owner_name, email: me.owner_email });
      setView("admin");
    } catch (error) {
      api.logout();
      try {
        sessionStorage.removeItem(OWNER_HOME_TOKEN_KEY);
        sessionStorage.removeItem(OWNER_MODE_KEY);
      } catch {
        // Ignore optional storage cleanup failures.
      }
      setAppOwnerMode(false);
      setActiveRestaurant(null);
      setActor(null);
      setView("portal");
      setApiError(error.message);
    }
  };

  if (restoring) {
    return (
      <div className="portal-page" style={{ display: "grid", placeItems: "center", minHeight: "100vh" }}>
        <div className="panel" style={{ padding: "28px 36px", textAlign: "center" }}>
          <b>Restoring Zelvora Restaurant OS session...</b>
        </div>
      </div>
    );
  }

  if (view === "customer" && qrTarget.slug) {
    return (
      <CustomerQRView
        slug={qrTarget.slug}
        tableLabel={qrTarget.table}
        qrToken={qrTarget.qr}
        onExit={activeRestaurant ? () => setView("admin") : exitToPortal}
      />
    );
  }

  if (view === "admin" && activeRestaurant) {
    return (
      <RestaurantDashboard
        restaurant={activeRestaurant}
        actor={actor || { role: "OWNER", name: activeRestaurant.owner_name, email: activeRestaurant.owner_email }}
        appOwnerMode={appOwnerMode}
        onManageConsole={manageRestaurantConsole}
        onExitAppOwnerMode={exitAppOwnerMode}
        onRestaurantUpdated={(updated) => {
          setActiveRestaurant(updated);
          loadRestaurants();
        }}
        onOpenCustomerQR={openCustomerQR}
        onSwitchPortal={appOwnerMode ? exitAppOwnerMode : exitToPortal}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <>
      {apiError && (
        <div className="global-api-banner">
          Backend offline ({apiError}). Start FastAPI backend on port 8000 (run-backend.bat).
        </div>
      )}
      <PortalLanding
        restaurants={restaurants}
        signedInRestaurant={activeRestaurant}
        actor={actor}
        onOpenDashboard={() => setView("admin")}
        onAuthSuccess={(res) => {
          loadRestaurants();
          setActiveRestaurant(res.restaurant || res);
          setActor(res.actor || { role: "OWNER", name: (res.restaurant || res).owner_name });
          setView("admin");
        }}
        onSignOut={handleSignOut}
        onOpenCustomerQR={openCustomerQR}
      />
    </>
  );
}
