import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-100 p-6">
      <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center space-y-5 shadow-2xl">
        <div className="text-xs font-semibold uppercase tracking-widest text-amber-400">404</div>
        <h1 className="text-2xl font-bold text-white">Page not found</h1>
        <p className="text-sm text-slate-400">
          The requested page or resource could not be found.
        </p>
        <div className="flex items-center justify-center gap-3">
          <Link
            href="/admin"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 transition-colors"
          >
            Admin Console
          </Link>
          <Link
            href="/"
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors"
          >
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}
