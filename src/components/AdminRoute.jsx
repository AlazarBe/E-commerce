import { useContext } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { AuthContext } from "../contexts/authContext";
import { isStaffRole, isUserActive } from "../utils/rolePermissions";

function AdminRoute() {
  const { user } = useContext(AuthContext);

  const canAccessAdmin = Boolean(
    user && isUserActive(user) && isStaffRole(user.role)
  );

  return canAccessAdmin ? <Outlet /> : <Navigate to="/" replace />;
}

export default AdminRoute;
