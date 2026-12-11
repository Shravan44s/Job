import { WifiOff } from "lucide-react";

export const metadata = { title: "Offline" };

export default function Offline() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="glass max-w-sm rounded-3xl p-8">
        <WifiOff className="mx-auto mb-4 size-10 text-muted" aria-hidden />
        <h1 className="text-xl font-semibold">You&apos;re offline</h1>
        <p className="mt-2 text-sm text-muted">Reconnect to sync your jobs, resumes and applications.</p>
      </div>
    </main>
  );
}
