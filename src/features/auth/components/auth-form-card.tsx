import type { ReactNode } from "react";
import Link from "next/link";
import { Activity } from "lucide-react";
import styles from "./auth-presentation.module.css";

interface AuthFormCardProps {
    eyebrow: string;
    title: string;
    description: string;
    alternatePrompt: string;
    alternateLabel: string;
    alternateHref: "/login" | "/signup";
    children: ReactNode;
}

export function AuthFormCard({ eyebrow, title, description, alternatePrompt, alternateLabel, alternateHref, children }: AuthFormCardProps) {
    return <section className={styles.card} aria-labelledby="auth-title">
        <div className={`${styles.cardHeading} mb-6`}>
            <p className="flex items-center gap-2 text-xs font-semibold tracking-widest text-primary uppercase"><Activity className="size-4" aria-hidden="true" />{eyebrow}</p>
            <h1 id="auth-title" className="mt-2 text-2xl leading-tight font-semibold tracking-tight text-text-primary sm:text-3xl">{title}</h1>
            <p className="mt-2 text-sm leading-6 text-text-secondary">{description}</p>
        </div>
        {children}
        <p className={`${styles.cardFooter} mt-5 border-t border-border-subtle pt-4 text-center text-sm leading-6 text-text-secondary`}>
            {alternatePrompt}{" "}<Link href={alternateHref} className="inline-flex min-h-11 items-center rounded-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">{alternateLabel}</Link>
        </p>
    </section>;
}
