import Nav from "@/components/Nav";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/firebaseAdmin";

const countWhere = (collection: string, field: string, values: string[]) =>
  adminDb()
    .collection(collection)
    .where(field, "in", values)
    .count()
    .get()
    .then((s) => s.data().count)
    .catch(() => 0);

export default async function PanelLayout({ children }: LayoutProps<"/">) {
  const admin = await requireAdmin();
  const [openFeedback, openPublic, openAccount, pendingAppeals] = await Promise.all([
    countWhere("feedback", "status", ["open"]),
    countWhere("public_requests", "status", ["open"]),
    countWhere("account_requests", "status", ["pending", "in_progress"]),
    countWhere("moderation_appeals", "status", ["pending"]),
  ]);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Nav email={admin.email} badges={{
          "/feedback": openFeedback,
          "/requests": openPublic + openAccount,
          "/moderation": pendingAppeals,
        }} />
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8">{children}</main>
    </div>
  );
}
