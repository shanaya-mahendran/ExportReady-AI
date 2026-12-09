import { redirect } from "next/navigation";

/** The root opens the dashboard. The shipment list lives at /shipments. */
export default function RootPage() {
  redirect("/dashboard");
}
