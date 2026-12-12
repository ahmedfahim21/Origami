import { TaskView } from "@/components/origami/task-view";

export default async function Task({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TaskView key={id} id={id} />;
}
