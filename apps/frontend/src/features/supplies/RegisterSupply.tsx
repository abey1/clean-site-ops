import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shell } from "../../shell";

export function RegisterSupply({
  sessionId,
  membershipId,
  onRegistered,
}: {
  sessionId: string;
  membershipId: string;
  onRegistered?: () => void;
}) {
  const [itemName, setItemName] = useState("");
  const [itemCode, setItemCode] = useState("");
  const [category, setCategory] = useState("");
  const [unitOfMeasure, setUnitOfMeasure] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<"item" | "code" | "failed" | null>(null);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || itemName.trim() === "" || unitOfMeasure.trim() === "") return;
        setSaving(true);
        setNotice(null);
        setError(null);
        void register({ sessionId, membershipId, itemName, itemCode, category, unitOfMeasure, description }).then((result) => {
          setSaving(false);
          if (result !== "registered") {
            setError(result);
            return;
          }
          setNotice("The catalogue item is registered.");
          setItemName("");
          setItemCode("");
          setCategory("");
          setUnitOfMeasure("");
          setDescription("");
          onRegistered?.();
        });
      }}
    >
      <h2 className="text-lg font-semibold text-foreground">Register a catalogue item</h2>
      <Label htmlFor="supply-name">Item name</Label>
      <Input id="supply-name" value={itemName} disabled={saving} onChange={(event) => setItemName(event.target.value)} />
      <Label htmlFor="supply-code">Item code</Label>
      <Input id="supply-code" value={itemCode} disabled={saving} onChange={(event) => setItemCode(event.target.value)} />
      <Label htmlFor="supply-category">Category</Label>
      <Input id="supply-category" value={category} disabled={saving} onChange={(event) => setCategory(event.target.value)} />
      <Label htmlFor="supply-unit">Unit</Label>
      <Input id="supply-unit" value={unitOfMeasure} disabled={saving} onChange={(event) => setUnitOfMeasure(event.target.value)} />
      <Label htmlFor="supply-description">Description</Label>
      <Input id="supply-description" value={description} disabled={saving} onChange={(event) => setDescription(event.target.value)} />
      {notice !== null ? (
        <Alert variant="success" role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {error !== null ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            {error === "code" ? "That item code is already used." : error === "item" ? "The item needs a name and a unit." : "The catalogue item could not be registered."}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" disabled={saving || itemName.trim() === "" || unitOfMeasure.trim() === ""}>
        {saving ? <Loader2 aria-hidden="true" className="motion-safe:animate-spin" /> : null}
        <span>{saving ? "Saving…" : "Register item"}</span>
      </Button>
    </form>
  );
}

async function register(input: {
  sessionId: string;
  membershipId: string;
  itemName: string;
  itemCode: string;
  category: string;
  unitOfMeasure: string;
  description: string;
}): Promise<"registered" | "item" | "code" | "failed"> {
  const response = await fetch(`${shell.apiBaseUrl}/supplies`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as { outcome?: unknown; error?: unknown };
  if (payload.outcome === "registered") return "registered";
  if (payload.error === "item" || payload.error === "code") return payload.error;
  return "failed";
}
