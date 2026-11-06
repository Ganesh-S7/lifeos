"use client";

import * as Popover from "@radix-ui/react-popover";
import { useEffect, useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, Input, Select } from "@/components/ui";
import { careerApplicationsPath } from "../api/career-api";
import { applicationStatusOptions } from "./application-status";

const textFilters = [
    { key: "location", label: "Location", placeholder: "e.g. Bengaluru" },
    { key: "workMode", label: "Work mode", placeholder: "e.g. Remote" },
    { key: "employmentType", label: "Employment type", placeholder: "e.g. Full-time" },
] as const;
const sortOptions = [
    { value: "updated-desc", label: "Recently updated" },
    { value: "applied-desc", label: "Applied date, newest first" },
    { value: "applied-asc", label: "Applied date, oldest first" },
    { value: "company-asc", label: "Company, A to Z" },
];
const filterKeys = ["status", "location", "workMode", "employmentType", "archived", "q"];

export function ApplicationFilters({ query }: { query: string }) {
    const router = useRouter();
    const id = useId();
    const params = new URLSearchParams(query);
    const [open, setOpen] = useState(false);
    const [mobile, setMobile] = useState(false);
    const [search, setSearch] = useState(params.get("q") ?? "");
    const [status, setStatus] = useState(params.get("status") ?? "all");
    const [archived, setArchived] = useState(params.get("archived") ?? "false");
    useEffect(() => {
        const media = window.matchMedia("(max-width: 639px)");
        const update = () => setMobile(media.matches);
        update();
        media.addEventListener("change", update);
        return () => media.removeEventListener("change", update);
    }, []);

    function navigate(next: URLSearchParams) {
        next.delete("offset");
        const value = next.toString();
        router.push(value ? `${careerApplicationsPath}?${value}` : careerApplicationsPath, { scroll: false });
    }
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const next = new URLSearchParams(query);
        for (const { key } of textFilters) {
            const value = String(data.get(key) ?? "").trim();
            if (value) next.set(key, value); else next.delete(key);
        }
        if (status !== "all") next.set("status", status); else next.delete("status");
        if (archived === "true") next.set("archived", archived); else next.delete("archived");
        navigate(next);
        setOpen(false);
    }
    const active = filterKeys.filter((key) => params.has(key) && (key !== "archived" || params.get(key) === "true"));
    const trigger = <Button className="min-h-11" variant="secondary">Filters{active.filter((key) => key !== "q").length > 0 ? ` (${active.filter((key) => key !== "q").length})` : ""}</Button>;
    const form = <form aria-label="Filter applications" onSubmit={submit} className="space-y-4">
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <Select id={`${id}-status`} label="Status" options={[{ value: "all", label: "All statuses" }, ...applicationStatusOptions]}
                value={status} onChange={(value) => setStatus(value ?? "all")} triggerClassName="h-11 sm:h-11" />
            <Select id={`${id}-visibility`} label="Visibility" options={[{ value: "false", label: "Active" }, { value: "true", label: "Archived" }]}
                value={archived} onChange={(value) => setArchived(value ?? "false")} triggerClassName="h-11 sm:h-11" />
            {textFilters.map(({ key, label, placeholder }) => <Input key={key} name={key} label={label} placeholder={placeholder}
                defaultValue={params.get(key) ?? ""} maxLength={191} className="h-11 sm:h-11" />)}
        </div>
        <Button className="min-h-11 w-full sm:w-auto" type="submit">Apply filters</Button>
    </form>;
    return <Card className="space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-end gap-2">
            <form aria-label="Search applications" className="min-w-0 flex-1 basis-48" onSubmit={(event) => {
                event.preventDefault();
                const next = new URLSearchParams(query);
                if (search.trim()) next.set("q", search.trim()); else next.delete("q");
                navigate(next);
            }}>
                <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1"><Input label="Search" type="search" placeholder="Company or job title" value={search}
                        onChange={(event) => setSearch(event.target.value)} maxLength={191} className="h-11 sm:h-11" /></div>
                    <Button className="min-h-11" variant="secondary" type="submit">Search</Button>
                </div>
            </form>
            {mobile ? <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild>{trigger}</DialogTrigger>
                <DialogContent className="bottom-0 left-0 top-auto max-h-[90dvh] w-full max-w-none translate-x-0 translate-y-0 rounded-b-none p-4">
                    <DialogHeader className="mb-4"><DialogTitle>Filters</DialogTitle><DialogDescription>Choose which applications to show.</DialogDescription></DialogHeader>
                    {form}
                </DialogContent>
            </Dialog> : <Popover.Root open={open} onOpenChange={setOpen}>
                <Popover.Trigger asChild>{trigger}</Popover.Trigger>
                <Popover.Portal><Popover.Content align="end" sideOffset={8} collisionPadding={16}
                    aria-label="Application filters" className="z-50 max-h-[80dvh] w-[min(28rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-border bg-surface p-4 text-text-primary shadow-lg">
                    <h2 className="mb-3 font-semibold">Filters</h2>{form}
                </Popover.Content></Popover.Portal>
            </Popover.Root>}
            <div className="min-w-0 basis-full sm:basis-52"><Select id={`${id}-sort`} label="Sort by" options={sortOptions}
                value={params.get("sort") ?? "updated-desc"} triggerClassName="h-11 sm:h-11" onChange={(value) => {
                    const next = new URLSearchParams(query);
                    if (value && value !== "updated-desc") next.set("sort", value); else next.delete("sort");
                    navigate(next);
                }} /></div>
        </div>
        {active.length > 0 && <div aria-label="Active filters" className="flex flex-wrap items-center gap-2">
            {active.map((key) => {
                const label = key === "status" ? applicationStatusOptions.find((option) => option.value === params.get(key))?.label ?? params.get(key)
                    : key === "archived" ? "Archived" : params.get(key);
                const prefix = key === "q" ? "Search" : key === "status" ? "Status" : textFilters.find((field) => field.key === key)?.label;
                return <Button key={key} variant="secondary" className="min-h-11 max-w-full whitespace-normal break-words text-left" aria-label={`Remove ${prefix ?? "visibility"} filter`}
                    onClick={() => { const next = new URLSearchParams(query); next.delete(key); navigate(next); }}>
                    {prefix ? `${prefix}: ` : ""}{label} <span aria-hidden="true">×</span>
                </Button>;
            })}
            <Button className="min-h-11" variant="ghost" onClick={() => {
                const next = new URLSearchParams(query);
                filterKeys.forEach((key) => next.delete(key));
                navigate(next);
            }}>Clear All</Button>
        </div>}
    </Card>;
}
