"use client";
import { useState } from "react";
import { Input } from "@/components/ui/field";

/**
 * A datetime-local picker that submits a full ISO timestamp with the browser's UTC offset,
 * so the server never has to guess the user's time zone.
 */
export function LocalDateTimeInput({ name, required }: { name: string; required?: boolean }) {
  const [iso, setIso] = useState("");
  return (
    <>
      <Input
        type="datetime-local"
        required={required}
        onChange={(e) => {
          const d = new Date(e.target.value);
          setIso(Number.isNaN(d.getTime()) ? "" : d.toISOString());
        }}
      />
      <input type="hidden" name={name} value={iso} />
    </>
  );
}
