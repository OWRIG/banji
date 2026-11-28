import { createFileRoute } from "@tanstack/react-router"
import { LegacyClassPage } from "@/web/components/legacy-class-page"

export const Route = createFileRoute("/points")({
  component: () => <LegacyClassPage tab="points" />,
})
