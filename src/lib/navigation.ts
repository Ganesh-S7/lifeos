interface NavigationRoute {
    label: string;
    href: string;
    implemented: boolean;
    section: "workspace" | "manage" | null;
    parentHref?: string;
}

// Keep future destinations defined without advertising missing pages in the shell.
export const navigationRoutes: readonly NavigationRoute[] = [
    { label: "Overview", href: "/dashboard", implemented: true, section: "workspace" },
    { label: "Finance", href: "/finance", implemented: true, section: "workspace" },
    { label: "Health", href: "/health", implemented: true, section: "workspace" },
    {
        label: "Expenses",
        href: "/finance/expenses",
        parentHref: "/finance",
        implemented: true,
        section: null,
    },
    { label: "Goals", href: "/goals", implemented: false, section: "workspace" },
    {
        label: "Monthly Breakdown",
        href: "/finance/monthly-breakdown",
        parentHref: "/finance",
        implemented: true,
        section: null,
    },
    { label: "Habits & Tasks", href: "/habits", implemented: false, section: "workspace" },
    { label: "Career", href: "/career", implemented: true, section: "workspace" },
    { label: "Applications", href: "/career/applications", implemented: true, section: null, parentHref: "/career" },
    { label: "Pipeline", href: "/career/pipeline", implemented: true, section: null, parentHref: "/career" },
    { label: "Interviews", href: "/career/interviews", implemented: true, section: null, parentHref: "/career" },
    { label: "Follow-ups", href: "/career/follow-ups", implemented: true, section: null, parentHref: "/career" },
    { label: "Goals & Habits", href: "/goals-habits", implemented: true, section: "workspace" },
    { label: "Goals", href: "/goals-habits/goals", implemented: true, section: null, parentHref: "/goals-habits" },
    { label: "Habits", href: "/goals-habits/habits", implemented: true, section: null, parentHref: "/goals-habits" },
    { label: "Settings", href: "/settings", implemented: false, section: "manage" },
];

export const sidebarNavigation = navigationRoutes.filter(
    (route) => route.implemented && route.section !== null,
);

function normalizePathname(pathname: string): string {
    return pathname.replace(/\/+$/, "") || "/";
}

export function isNavigationActive(pathname: string, href: string): boolean {
    const path = normalizePathname(pathname);
    return path === href || (href !== "/dashboard" && path.startsWith(`${href}/`));
}

export function resolveBreadcrumbs(pathname: string): NavigationRoute[] {
    const path = normalizePathname(pathname);
    const current = navigationRoutes.find(
        (route) => route.implemented && route.href === path,
    );
    if (!current) {
        const career = sidebarNavigation.find((route) => route.href === "/career");
        if (career && /^\/career\/applications\/[^/]+$/.test(path)) {
            return [career, { label: "Application details", href: path, implemented: true, section: null }];
        }
        const detail = /^\/goals-habits\/(goals|habits)\/[^/]+$/.exec(path);
        if (detail) {
            const parents = resolveBreadcrumbs("/goals-habits/" + detail[1]);
            return [...parents, { label: detail[1] === "goals" ? "Goal details" : "Habit details", href: path, implemented: true, section: null }];
        }
        return [];
    }
    const parent = navigationRoutes.find(
        (route) => route.implemented && route.href === current.parentHref,
    );
    return parent ? [parent, current] : [current];
}
