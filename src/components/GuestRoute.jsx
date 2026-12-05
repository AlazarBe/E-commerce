import { useContext } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { AuthContext } from "../contexts/authContext";
import { getPostLoginRedirect } from "../utils/rolePermissions";

function GuestRoute({ children }) {
  const location = useLocation();
  const { isAuthenticated, user } = useContext(AuthContext);

  if (isAuthenticated) {
    return (
      <Navigate
        to={getPostLoginRedirect(user, location.state?.from)}
        replace
      />
    );
  }

  return children;
}

export default GuestRoute;
