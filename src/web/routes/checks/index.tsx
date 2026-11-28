import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"
import { LegacyClassPage } from "@/web/components/legacy-class-page"

export const Route = createFileRoute("/checks/")({
  validateSearch: z.object({ new: z.boolean().optional() }),
  component: () => <LegacyClassPage tab="checks" creating={Route.useSearch().new} />,
})
