'use client';

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';

// Dev convenience: `next dev` prefills a local test account from .env.local. Never applies to production builds.
const DEV_LOGIN = process.env.NODE_ENV === 'development'
  ? { email: process.env.NEXT_PUBLIC_DEV_LOGIN_EMAIL ?? '', password: process.env.NEXT_PUBLIC_DEV_LOGIN_PASSWORD ?? '' }
  : { email: '', password: '' };

export default function LoginForm() {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl');
  const router = useRouter();

  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [initialEmail, setInitialEmail] = useState(DEV_LOGIN.email);

  React.useEffect(() => {
    const saved = localStorage.getItem('remembered_email');
    if (saved) setInitialEmail(saved);
  }, []);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    const formData = new FormData(e.currentTarget);
    const email = ((formData.get('email') as string) || '').trim().toLowerCase();
    const password = formData.get('password') as string;
    const remember = formData.get('remember') === 'on';

    startTransition(async () => {
      if (!email || !password) {
        setError('Vui lòng nhập email và mật khẩu.');
        return;
      }

      const result = await signIn('credentials', {
        email,
        password,
        remember: String(remember),
        redirect: false,
        callbackUrl: callbackUrl || '/',
      });

      if (result?.error) {
        setError('Email hoặc mật khẩu không đúng.');
        return;
      }

      if (result?.ok) {
        if (remember) {
          localStorage.setItem('remembered_email', email);
        } else {
          localStorage.removeItem('remembered_email');
        }
        router.refresh();
        router.push(result.url || callbackUrl || '/');
        return;
      }

      setError('Tài khoản bị khoá hoặc có lỗi xảy ra.');
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="px-4 py-2.5 sm:py-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 text-sm">
          {error}
        </div>
      )}

      <div className="ui-field">
        <label className="ui-field-label" htmlFor="email">Email</label>
        <div className="ui-input-wrap">
          <Mail className="ui-input-icon" aria-hidden="true" />
          <input
            className="ui-input has-icon"
            id="email"
            name="email"
            defaultValue={initialEmail}
            key={initialEmail}
            placeholder="ban@email.com"
            type="email"
            autoComplete="email"
            required
            disabled={isPending}
          />
        </div>
      </div>

      <div className="ui-field">
        <div className="ui-field-label">
          <label htmlFor="password">Mật khẩu</label>
          <Link href="/forgot-password">Quên mật khẩu?</Link>
        </div>
        <div className="ui-input-wrap">
          <Lock className="ui-input-icon" aria-hidden="true" />
          <input
            className="ui-input has-icon has-action"
            id="password"
            name="password"
            placeholder="Nhập mật khẩu"
            defaultValue={DEV_LOGIN.password}
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            disabled={isPending}
          />
          <button type="button" className="ui-input-action" onClick={() => setShowPassword(v => !v)}
            aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <label className="ui-check">
        <input type="checkbox" id="remember" name="remember" defaultChecked />
        Ghi nhớ đăng nhập
      </label>

      <button className="ui-submit !mt-6" type="submit" disabled={isPending}>
        {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
        {isPending ? 'Đang đăng nhập…' : 'Đăng nhập'}
      </button>
    </form>
  );
}
