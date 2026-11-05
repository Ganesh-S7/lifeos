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
    { label: "Career", href: "/career/applications", implemented: true, section: "workspace" },
    { label: "Overview", href: "/career", implemented: true, section: null, parentHref: "/career/applications" },
    { label: "Pipeline", href: "/career/pipeline", implemented: true, section: null, parentHref: "/career/applications" },
    { label: "Interviews", href: "/career/interviews", implemented: true, section: null, parentHref: "/career/applications" },
    { label: "Follow-ups", href: "/career/follow-ups", implemented: true, section: null, parentHref: "/career/applications" },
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
    if (href === "/career/applications" && ["/career", "/career/pipeline", "/career/interviews", "/career/follow-ups"].includes(path)) return true;
    return path === href || (href !== "/dashboard" && path.startsWith(`${href}/`));
}

export function resolveBreadcrumbs(pathname: string): NavigationRoute[] {
    const path = normalizePathname(pathname);
    const current = navigationRoutes.find(
        (route) => route.implemented && route.href === path,
    );
    if (!current) {
        const career = sidebarNavigation.find((route) => route.href === "/career/applications");
        if (career && /^\/career\/applications\/[^/]+$/.test(path)) {
            return [career, { label: "Application details", href: path, implemented: true, section: null }];
        }
        return [];
    }
    const parent = navigationRoutes.find(
        (route) => route.implemented && route.href === current.parentHref,
    );
    return parent ? [parent, current] : [current];
}
