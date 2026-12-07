import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PasswordForm } from './PasswordForm';

export const metadata: Metadata = { title: 'Change password' };

export default function PasswordPage() {
  return (
    <>
      <h1>Change password</h1>
      <Suspense>
        <PasswordForm />
      </Suspense>
    </>
  );
}
