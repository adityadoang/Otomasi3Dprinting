/** ID run diikat di server supaya agen tidak bisa menulis ke pesanan lain. */
export type AgentRunContext = { runId: string; orderId: string };
