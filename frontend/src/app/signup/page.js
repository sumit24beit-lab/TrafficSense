"use client";
import { useState } from "react";
import Link from "next/link";
import TrafficLogo from "@/components/auth/TrafficLogo";
import RoadNetwork from "@/components/auth/RoadNetwork";
import { signupUser } from "@/lib/auth";

export default function SignupPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState({
    type: "",
    message: "",
  });
  const [fieldErrors, setFieldErrors] = useState({});

async function handleSubmit(event) {
  event.preventDefault();

  const form = event.currentTarget;
  const formData = new FormData(form);

  const username = formData.get("username");
  const email = formData.get("email");
  const password = formData.get("password");
  const confirmPassword = formData.get("confirmPassword");

  // Clear previous errors.
  setFieldErrors({});
  setNotice({ type: "", message: "" });

  // Perform an immediate password confirmation check.
  if (password !== confirmPassword) {
    setFieldErrors({
      confirmPassword: "Your passwords do not match.",
    });

    setNotice({
      type: "error",
      message: "Please correct the highlighted field.",
    });

    return;
  }

  setIsSubmitting(true);

  try {
    // Send registration details to Django.
    const result = await signupUser({
      username,
      email,
      password,
      confirmPassword,
    });

    // Display Django's actual success response.
    setNotice({
      type: "success",
      message: result.message,
    });

    // Clear the form after successful registration.
    form.reset();

  } catch (error) {
    const errors = error.data?.errors || {};

    // Convert Django field errors into frontend field errors.
    const mappedErrors = {
      username: errors.username?.join(" "),
      email: errors.email?.join(" "),
      password: errors.password1?.join(" "),
      confirmPassword: errors.password2?.join(" "),
    };

    setFieldErrors(mappedErrors);

    setNotice({
      type: "error",
      message:
        error.data?.message ||
        error.message ||
        "Something went wrong. Please try again.",
    });

  } finally {
    setIsSubmitting(false);
  }
}

  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-2">

      {/* LEFT PANEL: SIGNUP FORM */}
      <section className="flex min-h-screen flex-col px-6 py-8 sm:px-12 lg:px-14 xl:px-20">
        <header>
          <TrafficLogo />
        </header>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-12">
          <div className="mb-7">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1.5 text-xs font-semibold text-[#d95c2d]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#f26b38]" />
              START YOUR JOURNEY
            </div>
            <h1 className="text-4xl font-bold tracking-tight text-[#17283d] sm:text-5xl">
              Create your
              <span className="text-[#f26b38]"> account.</span>
            </h1>
            <p className="mt-4 text-sm leading-7 text-slate-500">
              Join TrafficSense to explore local traffic conditions,
              share road updates and make smarter travel decisions.
            </p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="username"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Username
              </label>
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                placeholder="Choose a username"
                required
                minLength={3}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-[#f26b38] focus:bg-white focus:ring-4 focus:ring-orange-100"
              />
              {fieldErrors.username && (
                <p className="mt-1.5 text-xs text-red-600">
                    {fieldErrors.username}
                </p>
                )}
            </div>
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="Enter your email address"
                required
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-[#f26b38] focus:bg-white focus:ring-4 focus:ring-orange-100"
              />
              {fieldErrors.email && (
                <p className="mt-1.5 text-xs text-red-600">
                    {fieldErrors.email}
                </p>
                )}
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
                  autoComplete="new-password"
                  placeholder="Create a password"
                  required
                  minLength={8}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3.5 pr-20 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-[#f26b38] focus:bg-white focus:ring-4 focus:ring-orange-100"
                />
                {fieldErrors.password && (
                    <p className="mt-1.5 text-xs text-red-600">
                        {fieldErrors.password}
                    </p>
                )}
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-4 text-xs font-semibold text-slate-500 hover:text-[#f26b38]"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>
            <div>
              <label
                htmlFor="confirmPassword"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Confirm password
              </label>
              <div className="relative">
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  required
                  minLength={8}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3.5 pr-20 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-[#f26b38] focus:bg-white focus:ring-4 focus:ring-orange-100"
                />
                {fieldErrors.confirmPassword && (
                    <p className="mt-1.5 text-xs text-red-600">
                        {fieldErrors.confirmPassword}
                    </p>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setShowConfirmPassword(!showConfirmPassword)
                  }
                  className="absolute inset-y-0 right-4 text-xs font-semibold text-slate-500 hover:text-[#f26b38]"
                >
                  {showConfirmPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-xs leading-6 text-slate-500">
              <input
                type="checkbox"
                name="terms"
                required
                className="mt-1 h-4 w-4 shrink-0 accent-[#f26b38]"
              />
              <span>
                I agree to the TrafficSense Terms and Privacy Policy.
              </span>
            </label>
            <button
                type="submit"
                disabled={isSubmitting}
                className="group flex w-full items-center justify-center gap-3 rounded-xl bg-[#f26b38] px-5 py-4 text-sm font-bold text-white shadow-lg shadow-orange-200/50 transition hover:-translate-y-0.5 hover:bg-[#e65b2b] hover:shadow-xl active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-70"
                >
                {isSubmitting ? "Creating account..." : "Create my account"}
            </button>
            {notice.message && (
                <p
                    role={notice.type === "error" ? "alert" : "status"}
                    className={`rounded-lg border px-4 py-3 text-sm leading-6 ${
                    notice.type === "success"
                        ? "border-green-200 bg-green-50 text-green-700"
                        : "border-red-200 bg-red-50 text-red-700"
                    }`}
                >
                    {notice.message}
                </p>
            )}
          </form>
          <div className="my-7 flex items-center gap-4">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs font-medium text-slate-400">
              ALREADY A MEMBER?
            </span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>
          <Link
            href="/login"
            className="flex w-full items-center justify-center rounded-xl border border-slate-200 px-5 py-3.5 text-sm font-bold text-[#17283d] transition hover:border-[#f26b38] hover:bg-orange-50 hover:text-[#e56735]"
          >
            Sign in to your account
          </Link>
        </div>
        <footer className="flex flex-col justify-between gap-2 border-t border-slate-100 pt-5 text-xs text-slate-400 sm:flex-row">
          <p>© 2026 TrafficSense. All rights reserved.</p>
          <p>Smarter journeys start here.</p>
        </footer>
      </section>
      {/* RIGHT PANEL: BRAND EXPERIENCE */}
      <section className="relative hidden min-h-screen overflow-hidden bg-[#142438] p-10 text-white lg:flex lg:flex-col xl:p-14">
        <RoadNetwork />
        <div className="absolute inset-0 bg-gradient-to-br from-[#142438]/90 via-transparent to-[#0b1726]/90" />
        <div className="relative z-10 flex items-center justify-between">
          <p className="text-xs font-semibold tracking-[0.24em] text-slate-300">
            TRAFFICSENSE / COMMUNITY
          </p>

          <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[10px] tracking-wider text-slate-300">
            MOBILITY INTELLIGENCE
          </span>
        </div>
        <div className="relative z-10 my-auto max-w-xl py-16">
          <div className="mb-8 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-[#ff986f]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-6 w-6"
              aria-hidden="true"
            >
              <path
                d="M16 21V19C16 16.8 14.2 15 12 15H7C4.8 15 3 16.8 3 19V21"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
              <circle
                cx="9.5"
                cy="7"
                r="4"
                stroke="currentColor"
                strokeWidth="1.7"
              />
              <path
                d="M18 8V14M21 11H15"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <p className="mb-5 text-xs font-semibold tracking-[0.25em] text-[#ff986f]">
            BE PART OF THE CHANGE
          </p>
          <h2 className="max-w-lg text-4xl font-bold leading-[1.2] tracking-tight xl:text-5xl">
            Better journeys begin with
            <span className="text-[#ff986f]"> better awareness.</span>
          </h2>
          <p className="mt-6 max-w-md text-sm leading-8 text-slate-300">
            Every traffic update matters. Join a growing community
            that makes local road conditions easier to understand
            and everyday journeys more informed.
          </p>
          <div className="mt-12 space-y-5">
            <div className="flex items-start gap-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-400/15 text-[#ff986f]">
                01
              </span>
              <div>
                <h3 className="text-sm font-bold">Stay informed</h3>
                <p className="mt-1 text-xs leading-6 text-slate-400">
                  Explore local traffic reports and road conditions.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-400/15 text-[#ff986f]">
                02
              </span>
              <div>
                <h3 className="text-sm font-bold">Share what you see</h3>
                <p className="mt-1 text-xs leading-6 text-slate-400">
                  Help others by contributing useful road updates.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-400/15 text-[#ff986f]">
                03
              </span>
              <div>
                <h3 className="text-sm font-bold">Make informed decisions</h3>
                <p className="mt-1 text-xs leading-6 text-slate-400">
                  Turn traffic information into meaningful insights.
                </p>
              </div>
            </div>
          </div>
        </div>
        <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-6">
          <p className="text-xs text-slate-400">
            Built around people, places and everyday journeys.
          </p>
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-[#f26b38]" />
            <span className="text-[10px] font-medium tracking-wider text-slate-400">
              TRAFFIC INTELLIGENCE
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}
