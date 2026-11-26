// AuthGuard performs the equivalent check when someone opens a protected TrafficSense portal.
"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
export default function AuthGuard({ children }) {
  const router = useRouter();
  const [status, setStatus] = useState("checking");
  const [errorMessage, setErrorMessage] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  useEffect(() => {
    let isActive = true;
    async function verifyAuthentication() {
      try {
        const session = await getCurrentUser();
        if (!isActive) return;
        if (!session.authenticated) {
          setStatus("redirecting");
          router.replace("/login");
          return;
        }
        setStatus("authenticated");
      } catch (error) {
        if (!isActive) return;
        setErrorMessage(
          error.message ||
            "Unable to verify your session. Please try again."
        );
        setStatus("error");
      }
    }
    verifyAuthentication();
    return () => {
      isActive = false;
    };
  }, [router, retryCount]);
  // Authentication is still being checked.
  if (status === "checking" || status === "redirecting") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-5">
        <div className="text-center">
          <div
            className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-border border-t-accent"
            aria-hidden="true"
          />
          <p className="mt-4 text-sm font-semibold text-primary">
            {status === "redirecting"
              ? "Redirecting to login..."
              : "Verifying your session..."}
          </p>
        </div>
      </main>
    );
  }
  // Session verification encountered an unexpected error.
  if (status === "error") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-5">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-7 text-center shadow-sm">
          <h1 className="text-xl font-bold text-primary">
            Unable to verify your session
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted">
            {errorMessage}
          </p>
          <button
            type="button"
            onClick={() => {
              setErrorMessage("");
              setStatus("checking");
              setRetryCount((current) => current + 1);
            }}
            className="mt-6 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary/90"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }
  // Render protected portal content only after authentication.
  return children;
}
// getCurrentUser()	Checks the Django session
// useState()	Tracks authentication status
// useEffect()	Performs the session check when the guard mounts
// router.replace()	Redirects unauthenticated users
// isActive	Prevents updating state after the component is unmounted
// retryCount	Triggers another authentication check
// return children	Displays the protected portal after successful verification