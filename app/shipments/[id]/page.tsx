import ShipmentWorkspace from "./workspace";

// The shipment id is only known at request time, so this route cannot be prerendered.
export const instant = false;

export default async function ShipmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ShipmentWorkspace id={id} />;
}
