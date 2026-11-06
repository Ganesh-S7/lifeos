import { Badge } from "@/components/ui/badge";
import { CareerApplicationStatus } from "@/generated/prisma/enums";

const labels: Record<CareerApplicationStatus, string> = {
    INTERESTED: "Interested",
    APPLIED: "Applied",
    SCREENING: "Screening",
    INTERVIEW: "Interview",
    OFFER: "Offer",
    ACCEPTED: "Accepted",
    REJECTED: "Rejected",
    WITHDRAWN: "Withdrawn",
    NO_RESPONSE: "No response",
};

const variants = {
    INTERESTED: "neutral", APPLIED: "brand", SCREENING: "info", INTERVIEW: "info",
    OFFER: "warning", ACCEPTED: "success", REJECTED: "danger", WITHDRAWN: "neutral", NO_RESPONSE: "neutral",
} as const;

export const applicationStatusOptions = Object.values(CareerApplicationStatus).map((value) => ({ value, label: labels[value] }));

export function ApplicationStatus({ status }: { status: CareerApplicationStatus }) {
    return <Badge variant={variants[status]}>{labels[status]}</Badge>;
}
