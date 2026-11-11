import type { ReactNode } from "react";

import Link from "next/link";
import styles from "@/features/auth/components/auth-presentation.module.css";
import { AuthShowcase } from "@/features/auth/components/auth-showcase";

import {
    Activity,
    Sparkles,
} from "lucide-react";

interface AuthLayoutProps {
    children: ReactNode;
}

function BrandLogo() {
    return (
        <Link
            href="/"
            aria-label="LifeOS home"
            className="inline-flex min-h-11 w-fit items-center gap-2.5 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary lg:gap-3"
        >
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground lg:size-10">
                <Activity
                    size={22}
                    strokeWidth={2.2}
                    aria-hidden="true"
                />
            </span>

            <span>
                <span className="block text-lg font-semibold tracking-tight text-text-primary">
                    LifeOS
                </span>

                <span className="block text-xs text-text-secondary">
                    Your personal operating system
                </span>
            </span>
        </Link>
    );
}

export default function AuthLayout({
    children,
}: AuthLayoutProps) {
    return (
        <div className={styles.layout}>
            {/* Branding and illustration */}
            <aside className={styles.branding}>
                <div className="relative">
                    <BrandLogo />
                </div>

                <div className={styles.introduction}>
                    <div className={`${styles.introBadge} hidden w-fit items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text-secondary lg:inline-flex`}>
                        <Sparkles
                            size={14}
                            className="text-text-muted"
                            aria-hidden="true"
                        />

                        A little more clarity, every day
                    </div>

                    <h2 className={`${styles.introHeading} max-w-lg text-lg font-semibold leading-tight tracking-tight text-text-primary sm:text-xl lg:mt-4 lg:text-4xl lg:leading-[1.08] xl:text-[clamp(2.25rem,3.5vw,3rem)]`}>
                        Make room for{" "}
                        <span className={`${styles.headlineAccent} lg:block`}>
                            what matters.
                        </span>
                    </h2>

                    <p className={`${styles.introDescription} mt-2 hidden max-w-md text-sm leading-6 text-text-secondary sm:block sm:text-base lg:mt-4 lg:text-sm lg:leading-6`}>
                        Bring your finances and well-being together.
                        <span className="hidden lg:inline">
                            {" "}Track your progress, understand your habits,
                            and make more intentional decisions.
                        </span>
                    </p>

                    <AuthShowcase />
                </div>

                <footer className="relative hidden text-xs text-text-secondary lg:block">
                    A calmer way to manage everyday life.
                </footer>
            </aside>

            {/* Form panel */}
            <main className={styles.main}>
                <div className="w-full max-w-108">
                    {children}
                </div>
            </main>
            <footer className={styles.mobileFooter}>A calmer way to manage everyday life.</footer>
        </div>
    );
}
