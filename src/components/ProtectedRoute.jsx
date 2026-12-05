import { useContext } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { AuthContext } from "../contexts/authContext";

function ProtectedRoute() {
  const { isAuthenticated, authReady, authInitializationError } =
    useContext(AuthContext);
  const location = useLocation();

  if (!authReady) {
    return (
      <div role={authInitializationError ? "alert" : "status"}>
        {authInitializationError || "Restoring your account session..."}
      </div>
    );
  }

  return isAuthenticated ? (
    <Outlet />
  ) : (
    <Navigate to="/login" state={{ from: location }} replace />
  );
}

export default ProtectedRoute;
