'use client';

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import { Loader2, ArrowLeft, Mail } from 'lucide-react';
import { forgotPasswordAction } from '@/features/auth/actions/forgot-password';

export default function ForgotPasswordForm() {
  const [isPending, startTransition] = useTransition();
  const [email, setEmail] = useState('');
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      const result = await forgotPasswordAction(formData);
      if (result.success) {
        setSubmittedEmail(email);
      } else {
        setError(result.error);
      }
    });
  };

  if (submittedEmail) {
    return (
      <div className="text-center animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-8">
        <div className="w-20 h-20 bg-emerald-500/10 text-emerald-500 rounded-full flex items-center justify-center mx-auto mb-6 border border-emerald-500/20">
          <span className="material-icons text-4xl">mark_email_read</span>
        </div>
        <div className="space-y-2">
          <h3 className="text-2xl font-semibold text-zinc-900 dark:text-white font-display">Kiểm tra hộp thư</h3>
          <p className="text-sm text-zinc-500 dark:text-slate-500 font-medium">
            Chúng tôi đã gửi một liên kết khôi phục mật khẩu đến <br />
            <span className="font-semibold text-zinc-900 dark:text-white">{submittedEmail}</span>
          </p>
        </div>
        <div className="pt-6">
          <button onClick={() => setSubmittedEmail('')} className="text-[11px] font-semibold uppercase tracking-widest text-primary hover:text-primary/80 transition-colors">
            Thử lại với email khác
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="px-4 py-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 text-sm">
          {error}
        </div>
      )}

      <div className="ui-field">
        <label className="ui-field-label" htmlFor="email">Email</label>
        <div className="ui-input-wrap">
          <Mail className="ui-input-icon" aria-hidden="true" />
          <input className="ui-input has-icon" id="email" name="email" placeholder="ban@email.com" type="email" autoComplete="email"
            value={email} onChange={e => setEmail(e.target.value)} required disabled={isPending} />
        </div>
        <p className="ui-field-hint">Nhập email của tài khoản, chúng tôi sẽ gửi liên kết để đặt lại mật khẩu.</p>
      </div>

      <button className="ui-submit !mt-6" type="submit" disabled={isPending}>
        {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
        {isPending ? 'Đang gửi…' : 'Gửi liên kết khôi phục'}
      </button>

      <div className="mt-8 text-center">
        <Link href="/login" className="ui-link inline-flex items-center justify-center gap-1.5 text-sm">
          <ArrowLeft className="w-4 h-4" /> Quay lại đăng nhập
        </Link>
      </div>
    </form>
  );
}
