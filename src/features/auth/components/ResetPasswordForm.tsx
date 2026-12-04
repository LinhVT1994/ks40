'use client';

import React, { useState, useTransition, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Eye, EyeOff, Loader2, CheckCircle, Lock } from 'lucide-react';
import { resetPasswordAction } from '@/features/auth/actions/reset-password';

function ResetPasswordFormInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [isPending, startTransition] = useTransition();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  if (!token) {
    return (
      <div className="text-center space-y-4">
        <p className="text-rose-500 text-sm">Link không hợp lệ hoặc đã hết hạn.</p>
        <Link href="/forgot-password" className="text-sm text-primary hover:text-primary/80 transition-colors">
          Yêu cầu link mới
        </Link>
      </div>
    );
  }

  if (success) {
    return (
      <div className="text-center space-y-4">
        <div className="flex justify-center">
          <CheckCircle className="w-12 h-12 text-emerald-500" />
        </div>
        <p className="font-semibold text-zinc-800 dark:text-white">Đặt lại mật khẩu thành công!</p>
        <p className="text-sm text-zinc-500">Bạn có thể đăng nhập với mật khẩu mới ngay bây giờ.</p>
        <Link
          href="/login"
          className="inline-block w-full bg-gradient-to-r from-primary to-accent-purple text-white font-medium rounded-lg px-4 py-2.5 text-sm text-center hover:opacity-90 transition-opacity mt-2"
        >
          Đăng nhập
        </Link>
      </div>
    );
  }

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    const formData = new FormData(e.currentTarget);
    formData.set('token', token);

    startTransition(async () => {
      const result = await resetPasswordAction(formData);
      if (result.success) {
        setSuccess(true);
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="px-4 py-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 text-sm">
          {error}
        </div>
      )}

      <div className="ui-field">
        <label className="ui-field-label" htmlFor="password">Mật khẩu mới</label>
        <div className="ui-input-wrap">
          <Lock className="ui-input-icon" aria-hidden="true" />
          <input className="ui-input has-icon has-action" id="password" name="password" type={showPassword ? 'text' : 'password'}
            placeholder="Tối thiểu 8 ký tự" autoComplete="new-password" required disabled={isPending} />
          <button type="button" className="ui-input-action" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div className="ui-field">
        <label className="ui-field-label" htmlFor="confirm">Nhập lại mật khẩu</label>
        <div className="ui-input-wrap">
          <Lock className="ui-input-icon" aria-hidden="true" />
          <input className="ui-input has-icon" id="confirm" name="confirm" type="password" placeholder="Nhập lại mật khẩu" autoComplete="new-password" required disabled={isPending} />
        </div>
      </div>

      <button className="ui-submit !mt-6" type="submit" disabled={isPending}>
        {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
        {isPending ? 'Đang xử lý...' : 'Đặt lại mật khẩu'}
      </button>
    </form>
  );
}

export default function ResetPasswordForm() {
  return (
    <Suspense fallback={<div className="text-center text-sm text-zinc-500">Đang tải...</div>}>
      <ResetPasswordFormInner />
    </Suspense>
  );
}
