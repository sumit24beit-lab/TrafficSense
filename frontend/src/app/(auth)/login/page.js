"use client";
import TrafficLogo from "@/components/auth/TrafficLogo";
import AuthBrandPanel from "@/components/auth/AuthBrandPanel";
import { useState } from "react";
import { loginUser, getCurrentUser } from "@/lib/auth";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function LoginPage() {
    const router = useRouter();
    const [showPassword, setShowPassword] = useState(false);
    const [rememberMe, setRememberMe] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [notice, setNotice] = useState({
        type: "",
        message: "",
    });

async function handleSubmit(event) {
  event.preventDefault();

  const formData = new FormData(event.currentTarget);

  const identity = formData.get("identity")?.toString().trim();
  const password = formData.get("password");

  setNotice({ type: "", message: "" });
  setIsSubmitting(true);

  try {
    const result = await loginUser({
      identity,
      password,
      rememberMe,
    });
    // Verify that the browser retained the Django session.
    const session = await getCurrentUser();
    if (!session.authenticated) {
        throw new Error(
            "Login succeeded, but your browser session could not be verified."
        );
    }
    // Read the intended destination from the Login URL.
    const currentUrlParams = new URLSearchParams(window.location.search);
    const requestedDestination = currentUrlParams.get("next");
    // Allow only known internal portal destinations.
    const allowedDestinations = [
        "/citizen/dashboard",
        "/business",
    ];
    const preferredPortal = result?.user?.preferredPortal;
    const defaultDestination =
        preferredPortal === "business"
        ? "/business"
        : "/citizen/dashboard"
    const destination = allowedDestinations.includes(
        requestedDestination
    )
        ? requestedDestination
        : defaultDestination;
    // Redirect according to the selected portal.
    router.replace(destination);
    router.refresh();

    } catch (error) {
        setNotice({
        type: "error",
        message:
            error.data?.message ||
            error.message ||
            "Unable to sign in. Please try again.",
        });
    } finally {
        setIsSubmitting(false);
    }
    }
    return (
        <>
            {/* LEFT PANEL: LOGIN FORM */}
            <section className="flex min-h-screen flex-col px-6 py-8 sm:px-12 lg:px-14 xl:px-20">
                <header>
                    <TrafficLogo/>
                </header>
                <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-14">
                    <div className="mb-9">
                        <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1.5 text-xs font-semibold text-[#d95c2d]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#f26b38]"/>
                            YOUR CITY. YOUR JOURNEY.
                        </div>
                        <h1 className="text-4xl font-bold tracking-tight text-[#17283d] sm:text-5xl">
                            Welcome
                            <span className="text-[#f26b38]"> back.</span>
                        </h1>
                        <p className="mt-4 max-w-sm text-sm leading-7 text-slate-500">
                            Sign in to explore traffic insights, follow road conditions and
                            make better decisions for your everyday journeys.
                        </p>
                    </div>
                    <form onSubmit={handleSubmit} className="space-y-5">
                        <div>
                            <label
                                htmlFor="identity"
                                className="mb-2 block text-sm font-semibold text-slate-700"
                            >
                                Email or username
                            </label>
                            <input
                                id="identity"
                                name="identity"
                                type="text"
                                autoComplete="username"
                                placeholder="Enter your email or username"
                                required
                                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-[#f26b38] focus:bg-white focus:ring-4 focus:ring-orange-100"/>
                        </div>
                        <div>
                            <label
                                htmlFor="password"
                                className="mb-2 block text-sm font-semibold text-slate-700"
                            >
                                Password
                            </label>
                            <div className="relative">
                                <input
                                id="password"
                                name="password"
                                type={showPassword ? "text" : "password"}
                                autoComplete="current-password"
                                placeholder="Enter your password"
                                required
                                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3.5 pr-20 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-[#f26b38] focus:bg-white focus:ring-4 focus:ring-orange-100" />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute inset-y-0 right-4 text-xs font-semibold text-slate-500 transition hover:text-[#f26b38]"
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                >
                                    {showPassword ? "Hide" : "Show"}
                                </button>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-500">
                                <input
                                    type="checkbox"
                                    checked={rememberMe}
                                    onChange={(event) => setRememberMe(event.target.checked)}
                                    className="h-4 w-4 accent-[#f26b38]"
                                />
                                Remember me
                            </label>
                            <button
                                type="button"
                                onClick={() =>
                                    setNotice({
                                        type: "info",
                                        message: "Password recovery will be implemented in a later step.",
                                    })
                                }
                                className="text-sm font-semibold text-[#e56735] transition hover:text-[#c64e23]">
                                    Forgot password?
                            </button>
                        </div>
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="group flex w-full items-center justify-center gap-3 rounded-xl bg-[#f26b38] px-5 py-4 text-sm font-bold text-white shadow-lg shadow-orange-200/50 transition hover:-translate-y-0.5 hover:bg-[#e65b2b] hover:shadow-xl active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-70"
                            >
                            {isSubmitting
                                ? "Signing in..."
                                : "Sign in to TrafficSense"}
                                <svg
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    className="h-4 w-4 transition group-hover:translate-x-1"
                                    aria-hidden="true"
                                >
                                    <path
                                    d="M5 12H19M12 5L19 12L12 19"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    />
                                </svg>
                        </button>
                        {notice.message && (
                            <p
                                role={notice.type === "error" ? "alert" : "status"}
                                className={`rounded-lg border px-4 py-3 text-sm leading-6 ${
                                notice.type === "success"
                                    ? "border-green-200 bg-green-50 text-green-700"
                                    : notice.type === "info"
                                    ? "border-blue-200 bg-blue-50 text-blue-700"
                                    : "border-red-200 bg-red-50 text-red-700"
                                }`}
                            >
                                {notice.message}
                            </p>
                        )}
                    </form>
                    <div className="my-8 flex items-center gap-4">
                        <div className="h-px flex-1 bg-slate-200"/>
                        <span className="text-xs font-medium text-slate-400">
                            NEW TO TRAFFICSENSE?
                        </span>
                        <div className="h-px flex-1 bg-slate-200"/>
                    </div>
                    <Link
                        href="/signup"
                        className="flex w-full items-center justify-center rounded-xl border border-slate-200 px-5 py-3.5 text-sm font-bold text-[#17283d] transition hover:border-[#f26b38] hover:bg-orange-50 hover:text-[#e56735]">
                            Create an account
                    </Link>
                </div>
                <footer className="flex flex-col justify-between gap-2 border-t border-slate-100 pt-5 text-xs text-slate-400 sm:flex-row">
                    <p>© 2026 TrafficSense. All rights reserved.</p>
                    <p>Smarter journeys start here.</p>
                </footer>
            </section>
            {/* RIGHT PANEL: BRAND EXPERIENCE */}
            <AuthBrandPanel variant="login" />
        </>
    );
}
