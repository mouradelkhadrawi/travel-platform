import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RegisterForm } from './RegisterForm';

export const metadata: Metadata = { title: 'Sign up' };

export default function RegisterPage() {
  return (
    <>
      <h1>Create your account</h1>
      <Suspense>
        <RegisterForm />
      </Suspense>
    </>
  );
}
