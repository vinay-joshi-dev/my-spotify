'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Disc3 } from 'lucide-react';
import { loginSchema } from '@sonora/validation';
import { signIn } from '@/lib/auth-client';
import { Button, Input } from '@sonora/ui';
import { z } from 'zod';

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginForm) => {
    setErrorMsg(null);
    const res = await signIn.email({
      email: values.email,
      password: values.password,
    });
    if (res.error) {
      setErrorMsg(res.error.message || 'Invalid credentials');
      return;
    }
    router.push('/');
    router.refresh();
  };

  const handleGoogleLogin = async () => {
    await signIn.social({
      provider: 'google',
      callbackURL: window.location.origin,
    });
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-b from-[#18181f] to-[#09090b]">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121215] p-8 space-y-6 shadow-2xl">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1ed760] text-black">
            <Disc3 className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-extrabold">Log in to Sonora</h1>
          <p className="text-xs text-neutral-400">Stream millions of sounds with studio fidelity</p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">Email</label>
            <Input type="email" placeholder="alex@sonora.local" {...register('email')} />
            {errors.email && <p className="mt-1 text-xs text-red-400">{errors.email.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">Password</label>
            <Input type="password" placeholder="••••••••" {...register('password')} />
            {errors.password && <p className="mt-1 text-xs text-red-400">{errors.password.message}</p>}
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-red-500/15 border border-red-500/30 p-2.5 text-xs text-red-300">
              {errorMsg}
            </div>
          )}

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in...' : 'Log In'}
          </Button>
        </form>

        <div className="relative text-center text-xs text-neutral-500">
          <span className="bg-[#121215] px-2 relative z-10">or continue with</span>
          <div className="absolute inset-x-0 top-1/2 border-t border-white/10" />
        </div>

        <Button type="button" variant="outline" className="w-full" onClick={handleGoogleLogin}>
          Continue with Google
        </Button>

        <div className="rounded-lg bg-white/[0.04] p-3 text-[11px] text-neutral-400 space-y-1.5">
          <p className="font-semibold text-neutral-300">Quick Demo Accounts:</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setValue('email', 'alex@sonora.local');
                setValue('password', 'User1234!');
              }}
              className="rounded bg-white/10 px-2 py-1 hover:bg-white/20 cursor-pointer"
            >
              Premium User
            </button>
            <button
              type="button"
              onClick={() => {
                setValue('email', 'maya@sonora.local');
                setValue('password', 'User1234!');
              }}
              className="rounded bg-white/10 px-2 py-1 hover:bg-white/20 cursor-pointer"
            >
              Free User
            </button>
            <button
              type="button"
              onClick={() => {
                setValue('email', 'admin@sonora.local');
                setValue('password', 'Admin1234!');
              }}
              className="rounded bg-white/10 px-2 py-1 hover:bg-white/20 cursor-pointer"
            >
              Admin
            </button>
          </div>
        </div>

        <p className="text-center text-xs text-neutral-400">
          Don&apos;t have an account?{' '}
          <Link href="/auth/register" className="font-semibold text-[#1ed760] hover:underline">
            Sign up for Sonora
          </Link>
        </p>
      </div>
    </div>
  );
}
