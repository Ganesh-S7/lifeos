import { ApplicationDetailPage } from "@/features/career/components/application-detail-page";

export default async function CareerApplicationPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ApplicationDetailPage id={id} />;
}
