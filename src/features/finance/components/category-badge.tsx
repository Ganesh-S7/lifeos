import { Badge } from "@/components/ui/badge";
import { CategoryIcon } from "./category-icon";

/** Shared presentation for category labels; chart colour indicators stay independent. */
export function CategoryBadge({ category }: { category: string }) {
    return (
        <Badge variant="brand" className="max-w-full gap-1.5 border-primary/20!">
            <CategoryIcon category={category} />
            <span className="min-w-0 wrap-anywhere">{category}</span>
        </Badge>
    );
}
