"use server";
import { revalidatePath } from "next/cache";
import { ProfileSchema } from "@jobpilot/core";
import { requireUser } from "@/lib/supabase/server";

export type SaveProfileState = { ok?: boolean; errors?: { path: string; message: string }[]; error?: string };

const MAX_BYTES = 400_000;

export async function saveProfile(_prev: SaveProfileState, form: FormData): Promise<SaveProfileState> {
  const raw = form.get("profile");
  if (typeof raw !== "string" || raw.length > MAX_BYTES) return { error: "Profile is too large." };

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { error: "Invalid profile data." };
  }

  const parsed = ProfileSchema.safeParse(json);
  if (!parsed.success) {
    return {
      errors: parsed.error.issues.slice(0, 20).map((i) => ({ path: i.path.join("."), message: i.message })),
    };
  }

  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("profiles")
    .upsert({ user_id: user.id, data: parsed.data }, { onConflict: "user_id" });
  if (error) {
    console.error("saveProfile", error.message);
    return { error: "Couldn't save your profile. Try again." };
  }
  revalidatePath("/profile");
  revalidatePath("/dashboard");
  return { ok: true };
}
