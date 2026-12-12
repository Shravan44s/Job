"use client";
import { useActionState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { generateLinkedIn, type LinkedInState } from "../actions";

export function LinkedInForm({ defaultRoles, hasDraft }: { defaultRoles: string; hasDraft: boolean }) {
  const [state, action, pending] = useActionState<LinkedInState, FormData>(generateLinkedIn, {});
  return (
    <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <Field label="Target roles" hint="Comma separated, up to 5" className="flex-1">
        <Input name="roles" defaultValue={defaultRoles} maxLength={500} placeholder="Senior Frontend Engineer, Frontend Lead" />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
        {pending ? "Writing…" : hasDraft ? "Rewrite again" : "Rewrite"}
      </Button>
      {state.error && <p className="text-sm text-danger sm:basis-full" role="alert">{state.error}</p>}
    </form>
  );
}
