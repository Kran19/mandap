export default function AdminLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-8 w-56 rounded-lg bg-gray-200" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-xl bg-white ring-1 ring-gray-900/5 p-5">
            <div className="h-4 w-24 rounded bg-gray-200 mb-3" />
            <div className="h-7 w-16 rounded bg-gray-200" />
          </div>
        ))}
      </div>
      <div className="h-80 rounded-xl bg-white ring-1 ring-gray-900/5 p-6 space-y-4">
        <div className="h-5 w-40 rounded bg-gray-200" />
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-10 rounded bg-gray-100" />
          ))}
        </div>
      </div>
    </div>
  );
}
