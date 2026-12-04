"use client";

import { useState } from "react";
import { logoutUser } from "@/lib/auth";

export default function BusinessLogoutButton() {
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError("");

    try {
      await logoutUser();
      window.location.replace("/login");
    } catch (error) {
      setLogoutError(
        error.message || "Unable to log out. Please try again."
      );
      setLoggingOut(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleLogout}
        disabled={loggingOut}
        className="rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loggingOut ? "Logging out..." : "Logout"}
      </button>

      {logoutError && (
        <p
          role="alert"
          className="max-w-[220px] text-right text-xs text-red-200"
        >
          {logoutError}
        </p>
      )}
    </div>
  );
}