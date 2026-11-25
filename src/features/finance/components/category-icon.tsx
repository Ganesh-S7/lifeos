import { createElement } from "react";
import {
    Bike, Bus, CalendarClock, CarFront, Dumbbell, Fuel, HeartPulse, House,
    Layers, Pill, Plane, Receipt, Scissors, ShoppingBasket, ShoppingCart,
    Tag, TrendingUp, Utensils, WashingMachine, Wrench, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { categoryNameKey } from "../utils/expense-categories";

const categoryIcons = new Map<string, LucideIcon>([
    ["rent", House], ["groceries", ShoppingBasket], ["grocery", ShoppingBasket],
    ["food", Utensils], ["traveling", Plane], ["travelling", Plane], ["travel", Plane],
    ["taxi", CarFront], ["bills", Receipt], ["purchase", ShoppingCart],
    ["laundry", WashingMachine], ["fuel", Fuel], ["other", Tag], ["bike", Bike],
    ["emi", CalendarClock], ["gym", Dumbbell], ["sup", Pill], ["supplements", Pill],
    ["invest", TrendingUp], ["investment", TrendingUp], ["investments", TrendingUp],
    ["health", HeartPulse], ["transport", Bus], ["miscellaneous", Layers],
    ["grooming", Scissors], ["bike services", Wrench], ["bike service", Wrench],
]);

export function resolveCategoryIcon(category: string): LucideIcon {
    return categoryIcons.get(categoryNameKey(category)) ?? Tag;
}

/** Decorative: the adjacent category label supplies the accessible name. */
export function CategoryIcon({ category, className }: { category: string; className?: string }) {
    return createElement(resolveCategoryIcon(category), {
        "aria-hidden": true,
        focusable: "false",
        className: cn("size-3.5 shrink-0", className),
    });
}
