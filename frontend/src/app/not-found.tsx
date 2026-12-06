import { EmptyState } from '@/components/ui';

export default function NotFound() {
  return <EmptyState title="Page not found" text="It may have been removed, or it is private." action={{ href: '/', label: 'Go home' }} />;
}
