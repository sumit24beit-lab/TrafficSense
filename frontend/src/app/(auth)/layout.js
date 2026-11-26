export default function AuthLayout({ children }) {
  return (
    <main className="grid min-h-screen bg-surface lg:grid-cols-2">
      {children}
    </main>
  );
}