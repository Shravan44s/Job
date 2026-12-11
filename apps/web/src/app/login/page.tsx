import Link from "next/link";
import { Card } from "@/components/ui/card";
import { isSupabaseConfigured } from "@/lib/env";
import { safeNextPath } from "@/lib/utils";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  link: "That sign-in link is invalid or expired. Request a new one.",
  oauth: "Google sign-in failed. Please try again.",
  not_configured: "Supabase isn't configured yet — see the README setup steps.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2 font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="size-8" /> JobPilot
        </Link>
        <Card className="p-6">
          <h1 className="mb-1 text-xl font-semibold">Welcome</h1>
          <p className="mb-6 text-sm text-muted">Sign in or create your account.</p>
          {!isSupabaseConfigured() && (
            <p className="mb-4 rounded-xl bg-warning/15 p-3 text-xs text-warning">
              Setup needed: add your Supabase keys to <code>apps/web/.env.local</code>.
            </p>
          )}
          {error && ERRORS[error] && <p className="mb-4 rounded-xl bg-danger/10 p-3 text-sm text-danger" role="alert">{ERRORS[error]}</p>}
          <LoginForm next={safeNextPath(next)} />
        </Card>
        <p className="mt-6 text-center text-xs text-muted">
          We never post or apply on your behalf without your approval.
        </p>
      </div>
    </main>
  );
}
