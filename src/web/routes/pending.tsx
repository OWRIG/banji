import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"
import { LegacyClassPage } from "@/web/components/legacy-class-page"

export const Route = createFileRoute("/pending")({
  validateSearch: z.object({ class: z.union([z.string(), z.number().transform(String)]).optional() }),
  component: () => <LegacyClassPage tab="checks" code={Route.useSearch().class} pending />,
})
