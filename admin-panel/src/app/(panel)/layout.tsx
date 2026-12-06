import Nav from "@/components/Nav";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/firebaseAdmin";

export default async function PanelLayout({ children }: LayoutProps<"/">) {
  const admin = await requireAdmin();
  const openFeedback = await adminDb()
    .collection("feedback")
    .where("status", "==", "open")
    .count()
    .get()
    .then((s) => s.data().count)
    .catch(() => 0);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Nav email={admin.email} openFeedback={openFeedback} />
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8">{children}</main>
    </div>
  );
}
