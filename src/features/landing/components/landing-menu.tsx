"use client";

import Link from "next/link";
import { Menu } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu/dropdown-menu";

export function LandingMenu() {
    return <DropdownMenu>
        <DropdownMenuTrigger asChild>
            <IconButton aria-label="Open navigation" className="md:hidden"><Menu className="size-5" aria-hidden="true" /></IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56 max-w-[calc(100vw-2rem)]">
            {[
                ["Overview", "#overview"], ["Features", "#features"], ["Why LifeOS", "#why-lifeos"],
            ].map(([label, href]) => <DropdownMenuItem key={href} asChild className="min-h-11 sm:min-h-11"><a href={href}>{label}</a></DropdownMenuItem>)}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="min-h-11 sm:min-h-11"><Link href="/login">Sign In</Link></DropdownMenuItem>
            <DropdownMenuItem asChild className="min-h-11 sm:min-h-11"><Link href="/signup" className="font-semibold text-primary">Get Started</Link></DropdownMenuItem>
        </DropdownMenuContent>
    </DropdownMenu>;
}
