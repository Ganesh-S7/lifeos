"use client";

import { useState } from "react";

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
    signUpSchema,
    type SignUpFormValues,
} from "@/features/auth/schemas/auth-schemas";

export default function SignUpPage() {
    const router = useRouter();

    const [serverError, setServerError] = useState("");

    const {
        register,
        handleSubmit,
        formState: {
            errors,
            isSubmitting,
        },
    } = useForm<SignUpFormValues>({
        resolver: zodResolver(signUpSchema),

        defaultValues: {
            name: "",
            email: "",
            password: "",
            confirmPassword: "",
        },

        mode: "onTouched",
        reValidateMode: "onChange",
    });

    async function onSubmit(values: SignUpFormValues) {
        setServerError("");

        try {
            const { error } = await authClient.signUp.email({
                name: values.name.trim(),
                email: values.email.trim().toLowerCase(),
                password: values.password,
            });

            if (error) {
                setServerError(
                    error.message ||
                    "Unable to create your account. Please try again.",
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
            eyebrow="Get started"
            title="Create your account"
            description="Your finances and well-being, together in one place."
            alternatePrompt="Already have an account?"
            alternateLabel="Sign in"
            alternateHref="/login"
        >
            <form
                noValidate
                onSubmit={handleSubmit(onSubmit)}
                className="min-w-0"
                aria-busy={isSubmitting}
            >
                <Input
                    label="Full name"
                    type="text"
                    placeholder="Enter your name"
                    autoComplete="name"
                    maxLength={100}
                    required
                    disabled={isSubmitting}
                    {...register("name")}
                    error={errors.name?.message}
                />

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

                <Input
                    label="Password"
                    type="password"
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
                    maxLength={128}
                    required
                    disabled={isSubmitting}
                    {...register("password")}
                    error={errors.password?.message}
                />

                <Input
                    label="Confirm password"
                    type="password"
                    placeholder="Enter your password again"
                    autoComplete="new-password"
                    maxLength={128}
                    required
                    disabled={isSubmitting}
                    {...register("confirmPassword")}
                    error={errors.confirmPassword?.message}
                />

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

                            Creating account...
                        </>
                    ) : (
                        <>
                            Create account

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
