import AuthGuard from "@/components/auth/AuthGuard";

export default function BusinessLayout({ children }) {
    return (
        <AuthGuard>
            {children}
        </AuthGuard>
    );
}