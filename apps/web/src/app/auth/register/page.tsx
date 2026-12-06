'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Disc3 } from 'lucide-react';
import { registerSchema } from '@sonora/validation';
import { signUp } from '@/lib/auth-client';
import { Button, Input } from '@sonora/ui';
import { z } from 'zod';

type RegisterForm = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: RegisterForm) => {
    setErrorMsg(null);
    const res = await signUp.email({
      email: values.email,
      password: values.password,
      name: values.name,
    });
    if (res.error) {
      setErrorMsg(res.error.message || 'Registration failed');
      return;
    }
    router.push('/');
    router.refresh();
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-b from-[#18181f] to-[#09090b]">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121215] p-8 space-y-6 shadow-2xl">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1ed760] text-black">
            <Disc3 className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-extrabold">Create your Sonora account</h1>
          <p className="text-xs text-neutral-400">Free lossless-ready discovery and playlists</p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">Display Name</label>
            <Input placeholder="Jordan Taylor" {...register('name')} />
            {errors.name && <p className="mt-1 text-xs text-red-400">{errors.name.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">Email</label>
            <Input type="email" placeholder="jordan@example.com" {...register('email')} />
            {errors.email && <p className="mt-1 text-xs text-red-400">{errors.email.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-300 mb-1">Password</label>
            <Input type="password" placeholder="At least 8 characters" {...register('password')} />
            {errors.password && <p className="mt-1 text-xs text-red-400">{errors.password.message}</p>}
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-red-500/15 border border-red-500/30 p-2.5 text-xs text-red-300">
              {errorMsg}
            </div>
          )}

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Creating account...' : 'Sign Up'}
          </Button>
        </form>

        <p className="text-center text-xs text-neutral-400">
          Already have an account?{' '}
          <Link href="/auth/login" className="font-semibold text-[#1ed760] hover:underline">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
