"use client";

import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { requestCareer } from "../api/career-api";

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : "The request failed. Try again.";
}

export function useCareerResource<T>(
    path: string,
    load: (path: string, options: RequestInit) => Promise<T> = requestCareer<T>,
) {
    const { data: session, isPending } = authClient.useSession();
    const owner = isPending ? undefined : session?.user.id;
    const [revision, setRevision] = useState(0);
    const scope = JSON.stringify([owner, path]);
    const key = JSON.stringify([owner, path, revision]);
    const [result, setResult] = useState<{ key: string; scope: string; data?: T; error?: string }>();

    useEffect(() => {
        if (!owner) return;
        const controller = new AbortController();
        load(path, { signal: controller.signal }).then(
            (data) => { if (!controller.signal.aborted) setResult({ key, scope, data }); },
            (error: unknown) => {
                if (!controller.signal.aborted) setResult({ key, scope, error: errorMessage(error) });
            },
        );
        return () => controller.abort();
    }, [owner, path, scope, key, load]);

    const current = owner && result?.scope === scope && (result.key === key || result.data !== undefined) ? result : undefined;
    return {
        owner,
        data: current?.data,
        error: !owner && !isPending ? "Sign in to access your applications." : current?.error,
        refreshing: Boolean(owner && result?.scope === scope && result.key !== key),
        reload: () => setRevision((value) => value + 1),
        replace: (data: T) => setResult({ key, scope, data }),
    };
}

export function useCareerMutation() {
    const active = useRef<AbortController | null>(null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => () => active.current?.abort(), []);

    async function run<T>(
        write: (signal: AbortSignal) => Promise<T>,
        onSuccess: (value: T) => void,
        onError?: (error: unknown) => void,
    ) {
        if (active.current) return;
        const controller = new AbortController();
        active.current = controller;
        setError("");
        setPending(true);
        try {
            const result = await write(controller.signal);
            if (!controller.signal.aborted) onSuccess(result);
        } catch (cause) {
            if (!controller.signal.aborted) {
                setError(errorMessage(cause));
                onError?.(cause);
            }
        } finally {
            active.current = null;
            if (!controller.signal.aborted) setPending(false);
        }
    }

    return { pending, error, run, clearError: () => setError(""), isPending: () => active.current !== null };
}
