import { Suspense, type ReactNode } from 'react';
import AdminShell from '@/components/admin/AdminShell';
import PrivateArea from '@/components/auth/PrivateArea';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<AdminShell>{null}</AdminShell>}>
      <PrivateArea role="ADMIN">
        <AdminShell>{children}</AdminShell>
      </PrivateArea>
    </Suspense>
  );
}
