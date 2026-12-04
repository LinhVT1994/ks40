'use client';

import React, { Suspense, useState, useTransition } from 'react';
import Link from 'next/link';
import { Eye, EyeOff, Loader2, ArrowRight, ArrowLeft, AtSign, Lock, Mail, User } from 'lucide-react';
import SocialLogin from './SocialLogin';
import { registerAction } from '@/features/auth/actions/register';

export default function RegisterForm() {
  const [isPending, startTransition] = useTransition();
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    if (email.trim()) setStep(2);
  };

  const handleRegister = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    const formData = new FormData(e.currentTarget);
    formData.set('email', email);

    startTransition(async () => {
      const result = await registerAction(formData);
      if (result.success) {
        window.location.href = '/onboarding';
      } else {
        setError(result.error);
      }
    });
  };

  if (step === 1) {
    return (
      <div className="space-y-6">
        <Suspense><SocialLogin /></Suspense>
        <div className="relative flex items-center justify-center py-2">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-zinc-100 dark:border-white/5" />
          </div>
          <span className="relative px-3 bg-[var(--ui-panel)] text-[13px] text-muted">
            hoặc dùng email
          </span>
        </div>
        <form onSubmit={handleContinue} className="space-y-5">
          <div className="ui-field">
            <label className="ui-field-label" htmlFor="step1-email">Email</label>
            <div className="ui-input-wrap">
              <Mail className="ui-input-icon" aria-hidden="true" />
              <input className="ui-input has-icon" id="step1-email" placeholder="ban@email.com" type="email" autoComplete="email"
                value={email} onChange={e => setEmail(e.target.value)} required />
            </div>
          </div>
          <button className="ui-submit group" type="submit">
            Tiếp tục <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </button>
        </form>
      </div>
    );
  }

  return (
    <form onSubmit={handleRegister} className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <button type="button" onClick={() => setStep(1)} className="ui-link mb-2 inline-flex items-center gap-1.5 text-sm group/back">
        <ArrowLeft className="w-4 h-4 group-hover/back:-translate-x-1 transition-transform" /> Quay lại bước trước
      </button>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 text-sm">
          {error}
        </div>
      )}

      <div className="ui-field">
        <span className="ui-field-label">Email</span>
        <div className="ui-input-wrap">
          <Mail className="ui-input-icon" aria-hidden="true" />
          <input className="ui-input has-icon" type="email" value={email} disabled aria-label="Email" />
        </div>
      </div>

      <div className="ui-field">
        <label className="ui-field-label" htmlFor="username">Tên người dùng</label>
        <div className="ui-input-wrap">
          <AtSign className="ui-input-icon" aria-hidden="true" />
          <input className="ui-input has-icon" id="username" name="username" placeholder="ten_cua_ban" type="text" autoComplete="username" required disabled={isPending} />
        </div>
        <p className="ui-field-hint">Chữ cái, số, dấu chấm hoặc gạch dưới. Đây là địa chỉ trang cá nhân của bạn.</p>
      </div>

      <div className="ui-field">
        <label className="ui-field-label" htmlFor="name">Tên hiển thị</label>
        <div className="ui-input-wrap">
          <User className="ui-input-icon" aria-hidden="true" />
          <input className="ui-input has-icon" id="name" name="name" placeholder="Ví dụ: Anh Quân" type="text" autoComplete="name" required disabled={isPending} />
        </div>
      </div>

      <div className="ui-field">
        <label className="ui-field-label" htmlFor="password">Mật khẩu</label>
        <div className="ui-input-wrap">
          <Lock className="ui-input-icon" aria-hidden="true" />
          <input className="ui-input has-icon has-action" id="password" name="password" placeholder="Tối thiểu 8 ký tự" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required disabled={isPending} />
          <button type="button" className="ui-input-action" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div className="ui-field">
        <label className="ui-field-label" htmlFor="confirm">Nhập lại mật khẩu</label>
        <div className="ui-input-wrap">
          <Lock className="ui-input-icon" aria-hidden="true" />
          <input className="ui-input has-icon" id="confirm" name="confirm" placeholder="Nhập lại mật khẩu" type="password" autoComplete="new-password" required disabled={isPending} />
        </div>
      </div>

      <button className="ui-submit group !mt-6" type="submit" disabled={isPending}>
        {isPending ? 'Đang tạo tài khoản…' : 'Hoàn tất đăng ký'}
        {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />}
      </button>

      <p className="mt-6 text-center text-xs text-zinc-500 dark:text-slate-400 leading-relaxed">
        Bằng cách đăng ký, bạn đồng ý với <Link href="/terms" className="text-primary hover:underline">Điều khoản Dịch vụ</Link> và <Link href="/privacy" className="text-primary hover:underline">Chính sách Bảo mật</Link> của Lenote.
      </p>
    </form>
  );
}
