import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** Append-only audit trail of sensitive actions (approve, send, submit, connect). Never throws. */
export async function audit(
  userId: string,
  action: string,
  entity?: { type: string; id?: string },
  meta: Record<string, unknown> = {},
): Promise<void> {
  try {
    await createAdminClient()
      .from("audit_log")
      .insert({ user_id: userId, action, entity: entity?.type, entity_id: entity?.id, meta });
  } catch (err) {
    console.error("audit log write failed", action, err);
  }
}
