import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/auth/context";
import { SamadhanUsers } from "@/components/settings/SamadhanUsers";

export const Route = createFileRoute("/users")({
  head: () => ({ meta: [{ title: "Users | Blue Dots Dashboard" }] }),
  component: UsersPage,
});

/** Samadhan only; admins manage every login in Settings. */
function UsersPage() {
  const { session } = useAuth();
  return session?.role === "samadhan" ? <SamadhanUsers /> : <Navigate to="/settings" />;
}
