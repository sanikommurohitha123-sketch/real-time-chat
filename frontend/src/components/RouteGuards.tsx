import { Navigate } from "react-router-dom";
import type { ReactNode } from "react";
import { getAuthToken, getAuthUser } from "../utils/authStorage";

interface RouteGuardProps {
  children: ReactNode;
}

export function ProtectedRoute({ children }: RouteGuardProps) {
  const token = getAuthToken();
  const user = getAuthUser();

  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export function PublicRoute({ children }: RouteGuardProps) {
  const token = getAuthToken();
  const user = getAuthUser();

  if (token && user) {
    return <Navigate to="/chat" replace />;
  }

  return <>{children}</>;
}
