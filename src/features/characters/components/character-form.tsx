"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { PlusIcon } from "lucide-react";

import { createCharacter, updateCharacter } from "@/features/characters/actions/characters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { errorMessage } from "@/lib/userError";

export function CharacterForm({
  campaignId,
  characterId,
  defaultValues,
  trigger,
  terms,
}: {
  campaignId: string;
  /** The campaign's words for the DM and a character's race. */
  terms: { gm: string; ancestry: string; heritageAndBackground: boolean };
  characterId?: string;
  defaultValues?: {
    name: string;
    class: string;
    level: number;
    race: string | null;
    heritage?: string | null;
    background?: string | null;
    notes: string | null;
  };
  trigger?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const isEdit = !!characterId;

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      try {
        if (isEdit) {
          await updateCharacter(campaignId, characterId, formData);
        } else {
          await createCharacter(campaignId, formData);
        }
        toast.success("Character saved.");
        setOpen(false);
      } catch (e) {
        toast.error(errorMessage(e));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <PlusIcon /> Add my character
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit character" : "Add your character"}</DialogTitle>
          <DialogDescription>
            Visible to the {terms.gm} and the rest of the party.
          </DialogDescription>
        </DialogHeader>
        <form action={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="name">Name</Label>
              <Input id="name" name="name" defaultValue={defaultValues?.name} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="level">Level</Label>
              <Input
                id="level"
                name="level"
                type="number"
                min={1}
                max={20}
                defaultValue={defaultValues?.level ?? 1}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="class">Class</Label>
              <Input
                id="class"
                name="class"
                defaultValue={defaultValues?.class}
                placeholder="Rogue"
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="race">{terms.ancestry} (optional)</Label>
              <Input id="race" name="race" defaultValue={defaultValues?.race ?? ""} />
            </div>
          </div>
          {terms.heritageAndBackground && (
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="heritage">Heritage (optional)</Label>
                <Input id="heritage" name="heritage" maxLength={60} defaultValue={defaultValues?.heritage ?? ""} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="background">Background (optional)</Label>
                <Input id="background" name="background" maxLength={60} defaultValue={defaultValues?.background ?? ""} />
              </div>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="notes">Notes (optional)</Label>
            <Textarea id="notes" name="notes" defaultValue={defaultValues?.notes ?? ""} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
