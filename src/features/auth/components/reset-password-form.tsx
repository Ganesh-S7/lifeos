"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { Button, Input } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { resetPasswordSchema } from "../schemas/auth-schemas";
import { AuthFormCard } from "./auth-form-card";

export function ResetPasswordForm({ token }: { token?: string }) {
    const [completed, setCompleted] = useState(false);
    const [invalid, setInvalid] = useState(false);
    const [message, setMessage] = useState("");
    const submitting = useRef(false);
    const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof resetPasswordSchema>>({
        resolver: zodResolver(resetPasswordSchema),
        defaultValues: { password: "", confirmPassword: "" },
        mode: "onTouched",
    });

    async function submit({ password }: z.infer<typeof resetPasswordSchema>) {
        if (!token || submitting.current || completed || invalid) return;
        submitting.current = true;
        setMessage("");
        try {
            const { error } = await authClient.resetPassword({ token, newPassword: password });
            if (!error) {
                setCompleted(true);
            } else if (error.code === "INVALID_TOKEN") {
                setInvalid(true);
            } else if (error.status === 429) {
                setMessage("Too many attempts. Wait a few minutes and try again.");
            } else {
                setMessage("Unable to reset your password. Please try again.");
            }
        } catch {
            setMessage("Unable to reset your password. Please try again.");
        } finally {
            submitting.current = false;
        }
    }

    return <AuthFormCard eyebrow="Account recovery" title="Reset your password"
        description="Choose a new password for your LifeOS account."
        alternatePrompt="Ready to sign in?" alternateLabel="Return to login" alternateHref="/login">
        {completed ? <p role="status" className="text-sm text-text-secondary">
            Your password has been updated. Sign in with your new password.
        </p> : !token || invalid ? <div className="space-y-3 text-sm">
            <p role="alert" className="text-danger">This reset link is missing, invalid, expired or already used.</p>
            <Link href="/forgot-password" className="inline-flex min-h-11 items-center rounded-sm font-medium text-primary hover:underline focus-visible:outline-2">
                Request a new reset link
            </Link>
        </div> : <form noValidate onSubmit={event => void handleSubmit(submit)(event)} aria-busy={isSubmitting} className="space-y-4">
            <Input label="New password" type="password" autoComplete="new-password" minLength={8} maxLength={128}
                required disabled={isSubmitting} {...register("password")} error={errors.password?.message} />
            <Input label="Confirm new password" type="password" autoComplete="new-password" maxLength={128}
                required disabled={isSubmitting} {...register("confirmPassword")} error={errors.confirmPassword?.message} />
            {message && <p role="alert" className="rounded-lg border border-danger/20 bg-danger-subtle p-3 text-sm text-danger">{message}</p>}
            <Button type="submit" size="lg" disabled={isSubmitting} className="w-full">
                {isSubmitting ? "Resetting…" : "Reset password"}
            </Button>
        </form>}
    </AuthFormCard>;
}
