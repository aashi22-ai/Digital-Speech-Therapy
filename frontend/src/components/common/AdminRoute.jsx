import { Navigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import Spinner from "./Spinner";

// Like ProtectedRoute, but also requires a real authenticated admin session —
// sends unauthenticated users to /login and non-admins/demo tokens to /dashboard.
export default function AdminRoute({ children }) {
  const { user, loading } = useAuth();
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;

  if (loading) return <Spinner label="Verifying admin access..." />;
  if (!user || !token) return <Navigate to="/login" replace />;
  if (token === "demo-session-token" || user.isAdmin !== true) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
