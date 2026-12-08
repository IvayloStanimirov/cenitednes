import type { Metadata } from "next";
import { AdminApp } from "@/components/admin/AdminApp";
import { Container } from "@/components/ui";
import { ADMIN_BRANCH, ADMIN_REPO, SITE_NAME } from "@/lib/config";
import { CLIENT_DATA_BASE } from "@/lib/data";

export const metadata: Metadata = {
  title: { absolute: `Админ | ${SITE_NAME}` },
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <Container className="max-w-5xl pb-28">
      <AdminApp dataBase={CLIENT_DATA_BASE} defaultRepo={ADMIN_REPO} branch={ADMIN_BRANCH} />
    </Container>
  );
}
