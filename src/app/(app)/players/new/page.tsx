import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui";
import { PlayerForm } from "../player-form";
import { createPlayer } from "../actions";

export const metadata: Metadata = { title: "Add player" };

export default async function NewPlayerPage() {
  await requireStaff();
  return (
    <>
      <PageHeader title="Add player" />
      <Card>
        <PlayerForm action={createPlayer} submitLabel="Add player" />
      </Card>
    </>
  );
}
