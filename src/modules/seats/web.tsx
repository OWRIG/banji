import { lazy } from "react"
import type { WebModule } from "@/web/modules"

export const seatsWeb = {
  id: "seats",
  ClassTab: lazy(() => import("./board").then(({ SeatBoard }) => ({ default: SeatBoard }))),
} satisfies WebModule
