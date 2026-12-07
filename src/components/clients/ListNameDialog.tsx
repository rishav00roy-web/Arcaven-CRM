"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { useEffect, useState, type FormEvent } from "react";
import { Modal } from "@/components/Modal";
import { Button, Field, Input, Notice } from "@/components/ui";
import { errorMessage } from "@/lib/auth";

/** Create a new lead list, or rename one (when `list` is given). */
export function ListNameDialog({
  open,
  onClose,
  list,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  list?: { _id: string; name: string };
  onSaved: (id: string) => void;
}) {
  const create = useMutation(api.lists.create);
  const rename = useMutation(api.lists.rename);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(list?.name ?? "");
      setError(null);
    }
  }, [open, list]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Give the list a name.");
    setSaving(true);
    setError(null);
    try {
      if (list) {
        await rename({ id: list._id as Id<"leadLists">, name });
        onSaved(list._id);
      } else {
        onSaved(await create({ name }));
      }
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={list ? "Rename list" : "New list"} size="sm">
      <form onSubmit={submit} noValidate className="space-y-4">
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="List name" htmlFor="list-name" hint="For example: Shopify stores, Hiring signals, Realtors – NZ">
          <Input id="list-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={60} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            {list ? "Save" : "Create list"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
