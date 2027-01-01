"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type ConfirmOptions = {
  /** The question: "Remove Rin from the campaign?" */
  title: string;
  /** What happens if they say yes, if that's not obvious. */
  description?: React.ReactNode;
  /** The button that goes ahead: "Remove". */
  confirmLabel: string;
  /** The button that doesn't: "Cancel" unless given. */
  cancelLabel?: string;
  /** Red, for things that delete or can't be undone. */
  destructive?: boolean;
};

const Confirm = createContext<(options: ConfirmOptions) => Promise<boolean>>(async () => false);

/**
 * Asks before something that's hard to undo, in the app's own dialog (it
 * fits the theme and works on phones, unlike the browser's confirm box):
 *
 *   const confirm = useConfirm();
 *   if (!(await confirm({ title: "Delete it?", confirmLabel: "Delete", destructive: true }))) return;
 *
 * Resolves true if they pressed the confirm button, false if they pressed
 * Cancel, Escape or outside the dialog.
 */
export const useConfirm = () => useContext(Confirm);

/** Mounted once, in the root layout. */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [open, setOpen] = useState(false);
  const answer = useRef<((yes: boolean) => void) | null>(null);

  const settle = useCallback((yes: boolean) => {
    answer.current?.(yes);
    answer.current = null;
    setOpen(false);
  }, []);

  const confirm = useCallback(
    (next: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        answer.current?.(false); // a question left open is a no
        answer.current = resolve;
        setOptions(next);
        setOpen(true);
      }),
    [],
  );

  return (
    <Confirm.Provider value={confirm}>
      {children}
      <Dialog open={open} onOpenChange={(isOpen) => !isOpen && settle(false)}>
        {options && (
          <DialogContent
            role="alertdialog"
            showCloseButton={false}
            // No description: tell Radix it's on purpose rather than missing.
            {...(!options.description && { "aria-describedby": undefined })}
          >
            <DialogHeader>
              <DialogTitle>{options.title}</DialogTitle>
              {options.description && <DialogDescription>{options.description}</DialogDescription>}
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => settle(false)}>
                {options.cancelLabel ?? "Cancel"}
              </Button>
              <Button variant={options.destructive ? "destructive" : "default"} onClick={() => settle(true)} autoFocus>
                {options.confirmLabel}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </Confirm.Provider>
  );
}
