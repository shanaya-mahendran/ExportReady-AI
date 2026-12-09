import type { DiscrepancyRecord } from "../rules/route";
import { describeDiscrepancy } from "../rules/describe";

export interface EmailTemplateInput {
  shipmentReference: string;
  record: DiscrepancyRecord;
  recipientRole: "buyer" | "forwarder" | "documentation_team";
  senderName: string;
}

/**
 * A plain draft that works without any AI. The AI draft, when configured,
 * replaces this text but must pass the same post-checks.
 */
export function buildEmailTemplate(input: EmailTemplateInput): { subject: string; body: string } {
  const recipient =
    input.recipientRole === "buyer"
      ? "the buyer"
      : input.recipientRole === "forwarder"
        ? "the forwarder"
        : "the documentation team";

  const subject = `Clarification needed for shipment ${input.shipmentReference}`;
  const body = [
    "Hello,",
    "",
    `We are checking the documents for shipment ${input.shipmentReference} before they go to our Customs House Agent.`,
    "",
    `One value does not agree across the documents: ${describeDiscrepancy(input.record)}`,
    "",
    "Please confirm the correct value, or send a corrected document.",
    "",
    "Thank you,",
    input.senderName,
    "",
    `(Draft for ${recipient}. This is an internal document-readiness check, not customs approval.)`,
  ].join("\n");

  return { subject, body };
}
