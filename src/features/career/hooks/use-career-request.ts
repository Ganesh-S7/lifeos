"use client";

import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { requestCareer } from "../api/career-api";

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : "The request failed. Try again.";
}

export function useCareerResource<T>(path: string) {
    const { data: session, isPending } = authClient.useSession();
    const owner = isPending ? undefined : session?.user.id;
    const [revision, setRevision] = useState(0);
    const key = JSON.stringify([owner, path, revision]);
    const [result, setResult] = useState<{ key: string; data?: T; error?: string }>();

    useEffect(() => {
        if (!owner) return;
        const controller = new AbortController();
        requestCareer<T>(path, { signal: controller.signal }).then(
            (data) => { if (!controller.signal.aborted) setResult({ key, data }); },
            (error: unknown) => {
                if (!controller.signal.aborted) setResult({ key, error: errorMessage(error) });
            },
        );
        return () => controller.abort();
    }, [owner, path, key]);

    const current = owner && result?.key === key ? result : undefined;
    return {
        owner,
        data: current?.data,
        error: !owner && !isPending ? "Sign in to access your applications." : current?.error,
        reload: () => setRevision((value) => value + 1),
        replace: (data: T) => setResult({ key, data }),
    };
}

export function useCareerMutation() {
    const active = useRef<AbortController | null>(null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => () => active.current?.abort(), []);

    async function run<T>(write: (signal: AbortSignal) => Promise<T>, onSuccess: (value: T) => void) {
        if (active.current) return;
        const controller = new AbortController();
        active.current = controller;
        setError("");
        setPending(true);
        try {
            const result = await write(controller.signal);
            if (!controller.signal.aborted) onSuccess(result);
        } catch (cause) {
            if (!controller.signal.aborted) setError(errorMessage(cause));
        } finally {
            active.current = null;
            if (!controller.signal.aborted) setPending(false);
        }
    }

    return { pending, error, run, clearError: () => setError(""), isPending: () => active.current !== null };
}
