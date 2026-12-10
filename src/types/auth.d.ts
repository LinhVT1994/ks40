import 'next-auth';

declare module 'next-auth' {
  interface User {
    role?: 'ADMIN' | 'PREMIUM' | 'MEMBER';
    status?: 'ACTIVE' | 'LOCKED';
    username?: string | null;
    onboardingDone?: boolean;
    canWrite?: boolean;
    canConsult?: boolean;
    canSell?: boolean;
    /** Sổ note Premium now: role PREMIUM/ADMIN, or paid time still running (features/notes/premium). */
    notesPremium?: boolean;
  }
}
