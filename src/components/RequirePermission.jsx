import { useContext } from "react";
import { Link, Navigate } from "react-router-dom";
import { AuthContext } from "../contexts/authContext";
import {
  getDefaultAdminRoute,
  getRoleLabel,
  hasPermission,
} from "../utils/rolePermissions";

function RequirePermission({
  permission,
  redirectToDefault = false,
  children,
}) {
  const { user } = useContext(AuthContext);

  if (hasPermission(user, permission)) {
    return children;
  }

  const fallbackRoute = getDefaultAdminRoute(user);

  if (redirectToDefault) {
    return <Navigate to={fallbackRoute} replace />;
  }

  return (
    <div className="admin-access-denied" role="alert">
      <div className="access-denied-card">
        <span className="access-denied-icon" aria-hidden="true">
          🔒
        </span>
        <h2>Access Denied</h2>
        <p>
          Your current role (<strong>{getRoleLabel(user?.role)}</strong>) does
          not have permission to view this page.
        </p>
        <div className="access-denied-actions">
          <Link to={fallbackRoute} className="admin-btn-primary">
            Go to Permitted Page →
          </Link>
          <Link to="/" className="admin-btn-secondary">
            Return to Storefront
          </Link>
        </div>
      </div>
    </div>
  );
}

export default RequirePermission;
