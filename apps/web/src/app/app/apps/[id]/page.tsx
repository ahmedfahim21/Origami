import { AppPage } from "@/components/origami/app-page";

export default async function App({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AppPage key={id} id={id} />;
}
