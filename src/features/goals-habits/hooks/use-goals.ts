"use client";

import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { GoalRequestError, requestGoal } from "../api/goals";

const message = (error: unknown) => error instanceof Error ? error.message : "The request failed. Try again.";

export function useGoalResource<T>(path: string) {
    const session = authClient.useSession();
    const owner = session.isPending ? undefined : session.data?.user.id;
    const [revision, setRevision] = useState(0);
    const scope = JSON.stringify([owner, path]);
    const key = JSON.stringify([scope, revision]);
    const [result, setResult] = useState<{ scope: string; key: string; data?: T; error?: string }>();

    useEffect(() => {
        if (!owner) return;
        const controller = new AbortController();
        requestGoal<T>(path, { signal: controller.signal }).then(
            (data) => { if (!controller.signal.aborted) setResult({ scope, key, data }); },
            (error: unknown) => { if (!controller.signal.aborted) setResult({ scope, key, error: message(error) }); },
        );
        return () => controller.abort();
    }, [owner, path, key, scope]);

    const current = owner && result?.scope === scope && (result.key === key || result.data) ? result : undefined;
    return {
        owner, data: current?.data,
        error: !session.isPending && !owner ? "Sign in to manage goals." : current?.error,
        refreshing: Boolean(current && current.key !== key),
        reload: () => setRevision((value) => value + 1),
        replace: (data: T) => setResult({ scope, key, data }),
    };
}

export function useGoalMutation() {
    const active = useRef<AbortController | null>(null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    useEffect(() => () => active.current?.abort(), []);

    async function run<T>(write: (signal: AbortSignal) => Promise<T>, saved: (result: T) => void, conflict?: () => void) {
        if (active.current) return;
        const controller = new AbortController();
        active.current = controller;
        setPending(true);
        setError("");
        try {
            const result = await write(controller.signal);
            if (!controller.signal.aborted) saved(result);
        } catch (cause) {
            if (!controller.signal.aborted) {
                setError(message(cause));
                if (cause instanceof GoalRequestError && cause.status === 409) conflict?.();
            }
        } finally {
            active.current = null;
            if (!controller.signal.aborted) setPending(false);
        }
    }
    return { run, pending, error, clear: () => setError(""), busy: () => active.current !== null };
}
