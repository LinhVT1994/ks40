import AuthHeader from '@/components/layout/AuthHeader';
import AuthFooter from '@/components/layout/AuthFooter';

export const metadata = { robots: { index: false, follow: false } };

/** Screens where an app asks for access: the auth look, but only the card, centred, with nothing to sell. */
export default function ConsentLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ui-auth">
      <AuthHeader />
      <main className="relative z-10 flex flex-1 items-start justify-center px-4 pb-12 pt-6 sm:items-center sm:pt-10">{children}</main>
      <AuthFooter />
    </div>
  );
}
