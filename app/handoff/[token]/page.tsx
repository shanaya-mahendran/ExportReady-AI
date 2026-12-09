import HandoffView from "./handoff-view";

// The token is only known at request time, so this route cannot be prerendered.
export const instant = false;

export default async function HandoffPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <HandoffView token={token} />;
}
