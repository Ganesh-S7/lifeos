import { redirect } from "next/navigation";
import { careerApplicationsPath } from "@/features/career/api/career-api";

export default function CareerPage() {
    redirect(careerApplicationsPath);
}
