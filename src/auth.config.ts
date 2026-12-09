import type { NextAuthConfig } from 'next-auth';
import { allowedRedirect, isBrainHost } from '@/features/brain/lib/host';
import { communityOrigin, isCommunityHost } from '@/features/community/lib/host';
import { isNotesHost, notesOrigin } from '@/features/notes/host';

/*
 * AUTH_COOKIE_DOMAIN (e.g. ".lenote.dev") shares the sign-in with brain.lenote.dev. The shared cookie gets
 * its own name, so a host-only cookie from before can never shadow it (or survive a sign-out): everyone
 * signs in again once when it is turned on.
 */
const cookieDomain = process.env.AUTH_COOKIE_DOMAIN?.trim() || undefined;
const secureCookies = process.env.NODE_ENV === 'production';
const sharedSessionCookie = cookieDomain ? {
  sessionToken: {
    name: `${secureCookies ? '__Secure-' : ''}lenote.session-token`,
    options: { httpOnly: true, sameSite: 'lax' as const, path: '/', secure: secureCookies, domain: cookieDomain },
  },
} : undefined;

// Edge-compatible config (không import Prisma hay bcrypt)
export const authConfig: NextAuthConfig = {
  pages: {
    signIn: '/login',
    error:  '/login',
  },
  ...(sharedSessionCookie ? { cookies: sharedSessionCookie } : {}),
  callbacks: {
    // After signing in: this site, the Brain host (NEXT_PUBLIC_BRAIN_URL) or the community host, never anywhere else.
    redirect({ url, baseUrl }) {
      for (const origin of [communityOrigin(), notesOrigin()]) {
        if (!origin) continue;
        try { if (new URL(url).origin === origin) return url; } catch { /* a path */ }
      }
      return allowedRedirect(url, baseUrl);
    },
    session({ session, token }) {
      if (token) {
        session.user.id = token.id as string;
        (session.user as { role?: string }).role                   = token.role as string;
        (session.user as { status?: string }).status               = token.status as string;
        (session.user as { onboardingDone?: boolean }).onboardingDone = token.onboardingDone as boolean;
        (session.user as { canWrite?: boolean }).canWrite          = (token.canWrite as boolean) ?? false;
        (session.user as { canConsult?: boolean }).canConsult      = (token.canConsult as boolean) ?? false;
        (session.user as { canSell?: boolean }).canSell            = (token.canSell as boolean) ?? false;
      }
      return session;
    },
    authorized({ auth, request: { nextUrl, headers } }) {
      const isLoggedIn = !!auth?.user?.id && auth.user.status !== 'LOCKED';
      const path = nextUrl.pathname;
      // brain.lenote.dev: "/" is the Brain home, not the feed; the Brain pages check sign-in themselves.
      if (isBrainHost(headers.get('host')) && !['/login', '/register', '/forgot-password'].includes(path)) return true;
      // notes.lenote.dev: Sổ note's pages check sign-in themselves.
      if (isNotesHost(headers.get('host')) && !['/login', '/register', '/forgot-password'].includes(path)) return true;
      // community.lenote.dev: "/" is the community feed, open to everyone; its pages check sign-in themselves.
      if (isCommunityHost(headers.get('host')) && !['/login', '/register', '/forgot-password', '/onboarding'].some(p => path.startsWith(p))) return true;

      const isAdminRoute      = path.startsWith('/admin');
      const isOnboardingRoute = path.startsWith('/onboarding');
      const isAuthRoute       = ['/login', '/register', '/forgot-password'].includes(path);
      const isResetRoute      = path === '/reset-password';

      // Các route yêu cầu login (member area)
      const isProtectedRoute  = ['/settings', '/history', '/bookmarks', '/notifications', '/write'].some(p => path.startsWith(p));

      const role           = (auth?.user as { role?: string })?.role;
      const onboardingDone = (auth?.user as { onboardingDone?: boolean })?.onboardingDone;

      // Đã đăng nhập → redirect khỏi trang auth (trừ reset-password)
      if (isLoggedIn && isAuthRoute) {
        return Response.redirect(new URL(role === 'ADMIN' ? '/admin/overview' : '/', nextUrl));
      }

      // Reset password → ai cũng vào được
      if (isResetRoute) return true;

      // Chưa đăng nhập → không được vào các phân vùng bảo mật
      if (!isLoggedIn && (isAdminRoute || isProtectedRoute || isOnboardingRoute)) {
        return Response.redirect(new URL('/login', nextUrl));
      }

      // Đã đăng nhập + chưa onboarding → redirect /onboarding (trừ admin và profile)
      // Chú ý: Trang chủ (/) của Member cũng yêu cầu onboarding nếu đã login
      if (isLoggedIn && !onboardingDone && (path === '/' || isProtectedRoute) && role !== 'ADMIN') {
        return Response.redirect(new URL('/onboarding', nextUrl));
      }

      // Đã onboarding → không vào lại /onboarding (trừ trang thành công để xem animation)
      if (isLoggedIn && onboardingDone && isOnboardingRoute && path !== '/onboarding/success') {
        return Response.redirect(new URL('/', nextUrl));
      }

      // Admin route → chỉ ADMIN
      if (isLoggedIn && isAdminRoute) {
        if (role !== 'ADMIN') {
          return Response.redirect(new URL('/', nextUrl));
        }
      }

      return true;
    },
  },
  providers: [], // providers được thêm trong auth.ts
};
