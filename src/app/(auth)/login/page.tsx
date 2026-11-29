"use client";

import { useState } from "react";
import Link from "next/link";

import { AuthFormCard } from "@/features/auth/components/auth-form-card";
import { useRouter } from "next/navigation";

import {
    ArrowRight,
    LoaderCircle,
} from "lucide-react";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Button, Input } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

import {
    loginSchema,
    type LoginFormValues,
} from "@/features/auth/schemas/auth-schemas";

export default function LoginPage() {
    const router = useRouter();

    const [serverError, setServerError] = useState("");

    const {
        register,
        handleSubmit,
        formState: {
            errors,
            isSubmitting,
        },
    } = useForm<LoginFormValues>({
        resolver: zodResolver(loginSchema),

        defaultValues: {
            email: "",
            password: "",
        },

        mode: "onTouched",
        reValidateMode: "onChange",
    });

    async function onSubmit(values: LoginFormValues) {
        setServerError("");

        try {
            const { error } = await authClient.signIn.email({
                email: values.email.trim().toLowerCase(),
                password: values.password,
            });

            if (error) {
                setServerError(
                    "Unable to sign in. Check your email and password, then try again.",
                );

                return;
            }

            router.replace("/dashboard");
            router.refresh();
        } catch {
            setServerError(
                "Something went wrong. Please try again.",
            );
        }
    }

    return (
        <AuthFormCard
            eyebrow="Welcome back"
            title="Sign in to LifeOS"
            description="Pick up where you left off."
            alternatePrompt="Don’t have an account?"
            alternateLabel="Create one"
            alternateHref="/signup"
        >
            <form
                noValidate
                onSubmit={handleSubmit(onSubmit)}
                className="min-w-0"
                aria-busy={isSubmitting}
            >
                <Input
                    label="Email address"
                    type="email"
                    placeholder="you@example.com"
                    autoComplete="email"
                    maxLength={254}
                    required
                    disabled={isSubmitting}
                    {...register("email")}
                    error={errors.email?.message}
                />

                <div className="min-w-0">
                    <Input
                        label="Password"
                        type="password"
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        maxLength={128}
                        required
                        disabled={isSubmitting}
                        {...register("password")}
                        error={errors.password?.message}
                    />
                    <div className="flex justify-end">
                        <Link href="/forgot-password" className="inline-flex min-h-11 items-start rounded-sm pt-1 text-sm font-medium text-primary hover:underline focus-visible:outline-2">
                            Forgot password?
                        </Link>
                    </div>
                </div>

                {serverError && (
                    <div
                        role="alert"
                        aria-live="polite"
                        className="rounded-lg border border-danger/20 bg-danger-subtle p-3 text-sm text-danger"
                    >
                        {serverError}
                    </div>
                )}

                <Button
                    type="submit"
                    size="lg"
                    disabled={isSubmitting}
                    className="mt-2 w-full"
                >
                    {isSubmitting ? (
                        <>
                            <LoaderCircle
                                size={16}
                                className="animate-spin"
                                aria-hidden="true"
                            />

                            Signing in...
                        </>
                    ) : (
                        <>
                            Sign in

                            <ArrowRight
                                size={16}
                                aria-hidden="true"
                            />
                        </>
                    )}
                </Button>
            </form>
        </AuthFormCard>
    );
}
